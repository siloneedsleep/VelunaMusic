package xyz.siloneedsleep.velunamusic

import android.app.Application
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import xyz.siloneedsleep.velunamusic.ipc.VelunaHaloBridgeService
import xyz.siloneedsleep.velunamusic.media.VelunaPlaybackHolder

class VelunaApplication : Application() {

    override fun onCreate() {
        super.onCreate()
        VelunaPlaybackHolder.init(this)
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) {
                VelunaPlaybackHolder.notifyVisibilityChanged(inBackground = false)
            }

            override fun onStop(owner: LifecycleOwner) {
                VelunaPlaybackHolder.notifyVisibilityChanged(inBackground = true)
            }
        })
        VelunaHaloBridgeService.sendBridgeReadyBroadcast(this)
    }
}
