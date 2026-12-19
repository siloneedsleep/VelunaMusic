-keep interface xyz.siloneedsleep.veluna.ipc.** { *; }
-keep class xyz.siloneedsleep.veluna.ipc.** { *; }
-keepclassmembers class xyz.siloneedsleep.velunamusic.plugin.VelunaBridgePlugin {
    @android.webkit.JavascriptInterface <methods>;
}
