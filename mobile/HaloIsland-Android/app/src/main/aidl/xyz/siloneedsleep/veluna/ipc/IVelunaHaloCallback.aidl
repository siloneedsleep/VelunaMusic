package xyz.siloneedsleep.veluna.ipc;

oneway interface IVelunaHaloCallback {
    void onHello(String appVersion, String accentHex, String avatarUri);
    void onTrackState(String id, String title, String artist, String artworkUri, long durationMs, long positionMs, long anchorElapsedRealtimeMs, boolean playing, float playbackRate, String accentHex);
    void onLyricLine(String currentLine, long lineStartMs, long lineEndMs, boolean synced);
    void onAppVisibilityChanged(boolean inBackground);
}
