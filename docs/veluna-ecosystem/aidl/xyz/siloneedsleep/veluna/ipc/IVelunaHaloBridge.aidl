package xyz.siloneedsleep.veluna.ipc;

import xyz.siloneedsleep.veluna.ipc.IVelunaHaloCallback;

interface IVelunaHaloBridge {
    void registerCallback(IVelunaHaloCallback callback);
    void unregisterCallback(IVelunaHaloCallback callback);
    void requestSnapshot();
    void playPause();
    void next();
    void previous();
    void seekTo(long positionMs);
    void focusApp();
}
