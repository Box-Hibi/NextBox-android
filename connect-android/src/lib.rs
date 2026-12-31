//! Authenticated Android client of the Nextbox Connect v2 bootstrap.
use std::{io::{BufRead,BufReader,Read,Write},net::{Ipv4Addr,TcpStream},time::Duration};
use base64::{Engine,engine::general_purpose::URL_SAFE_NO_PAD as B64};
use spake2::{Spake2,Ed25519Group,Identity,Password};
use hmac::{Hmac,Mac};
use sha2::Sha256;
use serde_json::{Value,json};
type Result<T>=std::result::Result<T,&'static str>;
type H=Hmac<Sha256>;
fn bootstrap(ip:Ipv4Addr,port:u16,pin:&[u8])->Result<Value>{
    if !ip.is_private() || port!=9473 || pin.len()!=6 || !pin.iter().all(u8::is_ascii_digit){return Err("invalid")}
    let time=Duration::from_secs(4);
    let mut stream=TcpStream::connect_timeout(&(ip,port).into(),time).map_err(|_|"offline")?;
    stream.set_read_timeout(Some(time)).map_err(|_|"offline")?;
    stream.set_write_timeout(Some(time)).map_err(|_|"offline")?;
    let (state,a)=Spake2::<Ed25519Group>::start_a(&Password::new(pin),&Identity::new(b"Nextbox Android v2"),&Identity::new(b"Nextbox Windows v2"));
    let a=B64.encode(a);
    let req=json!({"version":2,"type":"pake","deviceName":"Android","A":a});
    writeln!(stream,"NB2 {req}").map_err(|_|"offline")?;
    let mut line=String::new();
    let start=std::time::Instant::now();
    let mut reader=BufReader::new(stream.take(1024));
    while line.len()<1024 {
        let remaining=time.checked_sub(start.elapsed()).ok_or("timeout")?;
        reader.get_ref().get_ref().set_read_timeout(Some(remaining)).map_err(|_|"timeout")?;
        let mut byte=[0];
        reader.read_exact(&mut byte).map_err(|_|"timeout")?;
        if byte[0]==b'\n'{break}
        if !byte[0].is_ascii(){return Err("invalid")}
        line.push(byte[0] as char);
    }
    if line.len()>=1024{return Err("invalid")}
    let v:Value=serde_json::from_str(&line).map_err(|_|"invalid")?;
    finish(state,&a,&v)
}
fn finish(state:Spake2<Ed25519Group>,a:&str,v:&Value)->Result<Value>{
    if v["version"]!=2 || v["type"]!="pake" {
        return Err(match v["code"].as_str(){Some("CODE_EXPIRED")=>"expired",Some("RATE_LIMIT")=>"limit",_=>"invalid"})
    }
    let field=|key:&str|v[key].as_str().ok_or("invalid");
    let (id,hash,ticket,b)=(field("deviceId")?,field("sha256")?,field("ticket")?,field("B")?);
    if ![id,hash].iter().all(|s|s.len()==64 && s.bytes().all(|c|c.is_ascii_hexdigit())) ||
        B64.decode(ticket).map_err(|_|"invalid")?.len()!=32 {return Err("invalid")}
    let key=state.finish(&B64.decode(b).map_err(|_|"invalid")?).map_err(|_|"badcode")?;
    let transcript=format!("NB2|{id}|{hash}|{ticket}|{}|{a}|{b}",B64.encode("Android"));
    let mut mac=H::new_from_slice(&key).map_err(|_|"invalid")?;
    mac.update(format!("server|{transcript}").as_bytes());
    mac.verify_slice(&B64.decode(field("proof")?).map_err(|_|"invalid")?).map_err(|_|"badcode")?;
    Ok(json!({"deviceId":id,"sha256":hash,"ticket":ticket,"key":B64.encode(key),"transcript":transcript}))
}

// JNA arrays have fixed sizes. No retained pointers or process-wide session keys.
#[no_mangle]
pub unsafe extern "C" fn nb_pair(ip:*const u8,pin:*const u8,out:*mut u8,capacity:i32)->i32 {
    if ip.is_null()||pin.is_null()||out.is_null()||capacity!=2048{return -1}
    let octets:[u8;4]=std::ptr::read(ip.cast());
    let code=std::slice::from_raw_parts(pin,6);
    let reply=bootstrap(Ipv4Addr::from(octets),9473,code).unwrap_or_else(|reason|json!({"error":reason})).to_string();
    if reply.len()>capacity as usize{return -1}
    std::ptr::copy_nonoverlapping(reply.as_ptr(),out,reply.len());
    reply.len() as i32
}

#[test]
fn paired_proofs_match_windows(){
    let pass=Password::new(b"004217");
    let left=Identity::new(b"Nextbox Android v2");
    let right=Identity::new(b"Nextbox Windows v2");
    let (client,a)=Spake2::<Ed25519Group>::start_a(&pass,&left,&right);
    let (server,b)=Spake2::<Ed25519Group>::start_b(&pass,&left,&right);
    let key=server.finish(&a).unwrap();
    let (a,b)=(B64.encode(a),B64.encode(b));
    let (id,cert,ticket)=("a".repeat(64),"b".repeat(64),B64.encode([42;32]));
    let tr=format!("NB2|{id}|{cert}|{ticket}|{}|{a}|{b}",B64.encode("Android"));
    let mut mac=H::new_from_slice(&key).unwrap();
    mac.update(format!("server|{tr}").as_bytes());
    let v=json!({"type":"pake","version":2,"B":b,"sha256":cert,"deviceId":id,"ticket":ticket,"proof":B64.encode(mac.finalize().into_bytes())});
    let auth=finish(client,&a,&v).unwrap();
    assert_eq!(auth["key"],B64.encode(key));
    assert_eq!(auth["transcript"],tr);
    assert!(bootstrap(Ipv4Addr::LOCALHOST,9473,b"004217").is_err());
}
