// Optional NDK library. Link with the official Discord Social SDK for Android.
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
std::string utf8(JNIEnv* env,jbyteArray data) {
    auto n=env->GetArrayLength(data);
    std::string out(n,'\0');
    if(n)env->GetByteArrayRegion(data,0,n,reinterpret_cast<jbyte*>(out.data()));
    return out;
}
}
extern "C" JNIEXPORT void JNICALL Java_io_github_boxhibi_nyxbox_DiscordPresence_publish(
    JNIEnv* env,jclass,jbyteArray title,jbyteArray artist,jlong start,jlong end) {
    if(!client){
        client=std::make_shared<discordpp::Client>();
        client->SetApplicationId(NEXTBOX_APP_ID);
    }
    discordpp::Activity a;
    a.SetType(discordpp::ActivityTypes::Listening);
    a.SetDetails(utf8(env,title));
    a.SetState(utf8(env,artist));
    discordpp::ActivityAssets assets;
    assets.SetLargeImage("nextbox");
    assets.SetLargeText("Nextbox");
    a.SetAssets(assets);
    discordpp::ActivityTimestamps times;
    times.SetStart(start);
    if(end>start)times.SetEnd(end);
    a.SetTimestamps(times);
    client->UpdateRichPresence(a,[](const discordpp::ClientResult&){});
}
extern "C" JNIEXPORT void JNICALL Java_io_github_boxhibi_nyxbox_DiscordPresence_pump(JNIEnv*,jclass){
    discordpp::RunCallbacks();
}
extern "C" JNIEXPORT void JNICALL Java_io_github_boxhibi_nyxbox_DiscordPresence_release(JNIEnv*,jclass){
    client.reset();
}
