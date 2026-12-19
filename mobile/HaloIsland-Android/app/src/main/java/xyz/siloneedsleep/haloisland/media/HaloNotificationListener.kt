package xyz.siloneedsleep.haloisland.media

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import xyz.siloneedsleep.haloisland.data.HaloStateStore

class HaloNotificationListener : NotificationListenerService() {

    override fun onListenerConnected() {
        super.onListenerConnected()
        HaloStateStore.refreshFallbackSessions()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn != null && sbn.packageName == VELUNA_PACKAGE) {
            HaloStateStore.onVelunaPackageActive()
        }
        HaloStateStore.refreshFallbackSessions()
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        HaloStateStore.refreshFallbackSessions()
    }

    companion object {
        private const val VELUNA_PACKAGE = "xyz.siloneedsleep.velunamusic"
    }
}
