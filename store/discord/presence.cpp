// Called exclusively from the player looper. Never pass OAuth credentials to RPC.
#include <jni.h>
#include <memory>
#include <string>
#define DISCORDPP_IMPLEMENTATION
#include "discordpp.h"
#ifndef NEXTBOX_APP_ID
#error "Set NEXTBOX_APP_ID to the Discord application ID"
#endif
namespace {
std::shared_ptr<discordpp::Client> client;
int generation=0;
int result=0;
std::string utf8(JNIEnv* env,jbyteArray data) {
    auto n=env->GetArrayLength(data);
    std::string out(n,'\0');
    if(n)env->GetByteArrayRegion(data,0,n,reinterpret_cast<jbyte*>(out.data()));
    return out;
}
}
extern "C" JNIEXPORT void JNICALL Java_io_github_boxhibi_nyxbox_DiscordPresence_publish(
    JNIEnv* env,jclass,jbyteArray title,jbyteArray artist,jbyteArray cover,jlong start,jlong end) {
    if(!client){
        client=std::make_shared<discordpp::Client>();
        client->SetApplicationId(NEXTBOX_APP_ID);
    }
    discordpp::Activity a;
    a.SetType(discordpp::ActivityTypes::Listening);
    a.SetDetails(utf8(env,title));
    a.SetState(utf8(env,artist));
    discordpp::ActivityAssets assets;
    const std::string logo="https://nextbox-store.onrender.com/nextbox.png";
    const auto art=utf8(env,cover);
    if(art.empty()){
        assets.SetLargeImage(logo);
        assets.SetLargeText("Nextbox");
    }else{
        assets.SetLargeImage(art);
        assets.SetLargeText(utf8(env,title));
        assets.SetSmallImage(logo);
        assets.SetSmallText("Nextbox");
    }
    a.SetAssets(assets);
    discordpp::ActivityTimestamps times;
    times.SetStart(start);
    if(end>start)times.SetEnd(end);
    a.SetTimestamps(times);
    const int request=++generation;
    result=0;
    client->UpdateRichPresence(a,[request](const discordpp::ClientResult& r){
        if(generation==request)result=r.Successful()?1:-1;
    });
}
extern "C" JNIEXPORT jint JNICALL Java_io_github_boxhibi_nyxbox_DiscordPresence_pump(JNIEnv*,jclass){
    discordpp::RunCallbacks();return result;
}
extern "C" JNIEXPORT void JNICALL Java_io_github_boxhibi_nyxbox_DiscordPresence_release(JNIEnv*,jclass){
    ++generation;result=0;
    if(client){client->ClearRichPresence();discordpp::RunCallbacks();client.reset();}
}
