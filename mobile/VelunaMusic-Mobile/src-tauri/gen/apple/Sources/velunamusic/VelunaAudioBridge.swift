import AVFoundation
import Foundation
import MediaPlayer

public final class VelunaAudioBridge {
    public static let shared = VelunaAudioBridge()

    private init() {}

    public func configureBackgroundSession() {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .default, options: [])
            try session.setActive(true)
        } catch {
            return
        }
    }

    public func registerRemoteCommands(
        onPlayPause: @escaping () -> Void,
        onNext: @escaping () -> Void,
        onPrevious: @escaping () -> Void,
        onSeek: @escaping (TimeInterval) -> Void
    ) {
        let center = MPRemoteCommandCenter.shared()
        center.playCommand.isEnabled = true
        center.pauseCommand.isEnabled = true
        center.togglePlayPauseCommand.isEnabled = true
        center.nextTrackCommand.isEnabled = true
        center.previousTrackCommand.isEnabled = true
        center.changePlaybackPositionCommand.isEnabled = true

        center.togglePlayPauseCommand.addTarget { _ in
            onPlayPause()
            return .success
        }
        center.playCommand.addTarget { _ in
            onPlayPause()
            return .success
        }
        center.pauseCommand.addTarget { _ in
            onPlayPause()
            return .success
        }
        center.nextTrackCommand.addTarget { _ in
            onNext()
            return .success
        }
        center.previousTrackCommand.addTarget { _ in
            onPrevious()
            return .success
        }
        center.changePlaybackPositionCommand.addTarget { event in
            guard let posEvent = event as? MPChangePlaybackPositionCommandEvent else {
                return .commandFailed
            }
            onSeek(posEvent.positionTime)
            return .success
        }
    }

    public func updateNowPlaying(
        title: String,
        artist: String,
        durationSeconds: TimeInterval,
        elapsedSeconds: TimeInterval,
        playbackRate: Double
    ) {
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: title,
            MPMediaItemPropertyArtist: artist,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: max(0, elapsedSeconds),
            MPNowPlayingInfoPropertyPlaybackRate: playbackRate
        ]
        if durationSeconds > 0 {
            info[MPMediaItemPropertyPlaybackDuration] = durationSeconds
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }
}
