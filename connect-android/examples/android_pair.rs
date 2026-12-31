//! One disposable local endpoint for a desktop JVM/JNA interoperability test.
use std::{net::{Ipv4Addr,TcpListener},io::{BufRead,BufReader,Write},process::{Command,Stdio}};
use base64::{Engine,engine::general_purpose::URL_SAFE_NO_PAD as B64};
use spake2::{Spake2,Ed25519Group,Identity,Password};
use hmac::{Hmac,Mac};
use sha2::Sha256;
use serde_json::{Value,json};
fn main(){
    let ip:Ipv4Addr=std::env::args().nth(1).unwrap().parse().unwrap();
    assert!(ip.is_private());
    let listener=TcpListener::bind((ip,9473)).unwrap();
    let child=Command::new("java").args(["-ea","-Djna.library.path=target/debug","-cp","test-classes:json.jar:jna.jar","io.github.boxhibi.nyxbox.Check",&ip.to_string()])
        .stdout(Stdio::piped()).spawn().unwrap();
    let (mut socket,peer)=listener.accept().unwrap();
    assert_eq!(peer.ip(),std::net::IpAddr::V4(ip));
    let mut raw=String::new();
    BufReader::new(&socket).read_line(&mut raw).unwrap();
    let m:Value=serde_json::from_str(raw.strip_prefix("NB2 ").unwrap()).unwrap();
    assert_eq!(m["version"],2);
    assert_eq!(m["type"],"pake");
    let a=m["A"].as_str().unwrap();
    let (server,b)=Spake2::<Ed25519Group>::start_b(&Password::new(b"004217"),&Identity::new(b"Nextbox Android v2"),&Identity::new(b"Nextbox Windows v2"));
    let key=server.finish(&B64.decode(a).unwrap()).unwrap();
    let (id,hash,ticket,b)=("a".repeat(64),"b".repeat(64),B64.encode([42;32]),B64.encode(b));
    let name=B64.encode(m["deviceName"].as_str().unwrap().as_bytes());
    let tr=format!("NB2|{id}|{hash}|{ticket}|{name}|{a}|{b}");
    let mut server_mac=Hmac::<Sha256>::new_from_slice(&key).unwrap();
    server_mac.update(format!("server|{tr}").as_bytes());
    let out=json!({"version":2,"type":"pake","deviceId":id,"sha256":hash,"ticket":ticket,"B":b,"proof":B64.encode(server_mac.finalize().into_bytes())});
    writeln!(socket,"{out}").unwrap();
    drop(socket);
    let reply=child.wait_with_output().unwrap();
    assert!(reply.status.success());
    let mut proof=Hmac::<Sha256>::new_from_slice(&key).unwrap();
    proof.update(format!("client|{tr}|{}","c".repeat(43)).as_bytes());
    proof.verify_slice(&B64.decode(std::str::from_utf8(&reply.stdout).unwrap().trim()).unwrap()).unwrap();
    println!("PASS: JNA, native bootstrap, Windows v2 transcript, six digits with leading zeros, JVM confirmation and controls");
}
