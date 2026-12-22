### Thông báo nhanh ở cạnh dưới cửa sổ.

likes-removed = { $count ->
   *[other] Đã bỏ thích { $count } bài hát
}

airplay-couldnt-play = Không thể phát trên { $name }: { $reason }
airplay-unreachable = không thể kết nối tới loa
airplay-busy = loa đang bận phát từ thiết bị khác
airplay-needs-pairing = loa yêu cầu mật khẩu hoặc ghép nối chưa được hỗ trợ
airplay-pairing-refused = loa từ chối ghép nối (trên Apple TV cần đặt Cài đặt › AirPlay và HomeKit › Cho phép truy cập thành Mọi người trong cùng mạng)
airplay-no-clock = loa không phản hồi xung nhịp đồng bộ (tường lửa có thể đang chặn cổng UDP 319 và 320)
airplay-clock-ports = cổng đồng bộ UDP 319 và 320 đang bị ứng dụng khác chiếm dụng
airplay-clock-ports-linux = cổng đồng bộ UDP 319 và 320 yêu cầu quyền hệ thống trên Linux (mở bằng "sudo sysctl net.ipv4.ip_unprivileged_port_start=319" hoặc cấp quyền CAP_NET_BIND_SERVICE)
airplay-failed = đã xảy ra sự cố kết nối
airplay-lost = Đã mất kết nối với loa AirPlay
cast-refused = loa từ chối phát (nếu loa thuộc nhóm hoặc cặp âm thanh nổi, hãy chọn nhóm đó)
cast-unreachable = loa không thể kết nối ngược về máy tính (có thể bị tường lửa chặn)
cast-lost = Đã mất kết nối với loa Chromecast

## Nhận diện bài hát (Shazam)

recognize-overline = Nhận diện nhạc · Thử nghiệm
recognize-song = Nhận diện bài hát
recognize-experimental = Thử nghiệm
recognize-waiting = Đang chờ âm thanh…
recognize-waiting-line = Hãy mở đoạn nhạc cần tìm ở ứng dụng khác
recognize-listening = Đang lắng nghe…
recognize-listening-line = Đã thu được âm thanh, hãy giữ nhạc tiếp tục phát
recognize-identifying = Đang nhận diện…
recognize-identifying-line = Đang tra cứu qua Shazam
recognize-no-match = Không tìm thấy kết quả
recognize-no-match-line = Shazam chưa nhận ra bản nhạc này
recognize-failed = Không thể nhận diện bài hát
recognize-unsupported = Máy tính này không hỗ trợ thu lại âm thanh hệ thống
recognize-headset-output = Không thể thu từ tai nghe này. Hãy chuyển đầu ra âm thanh sang loa ngoài rồi thử lại.
recognize-no-device = Không tìm thấy thiết bị đầu ra âm thanh để lắng nghe
recognize-nothing-playing = Hiện không có âm thanh nào đang phát
recognize-device-changed = Thiết bị đầu ra âm thanh vừa thay đổi. Vui lòng thử lại.
recognize-offline = Không thể kết nối Shazam. Hãy kiểm tra kết nối mạng.
recognize-no-answer = Shazam không phản hồi. Hãy thử lại sau giây lát.
recognize-rate-limited = { $secs ->
   *[other] Shazam đang tạm giới hạn yêu cầu. Thử lại sau { $secs } giây.
}
recognize-playing = Đang phát
recognize-play = Phát ngay
recognize-playlist = Thêm vào playlist
recognize-cancel = Hủy
recognize-dismiss = Đóng
toast-lyrics-saved = Đã lưu lời bài hát
toast-lyrics-reset-failed = Không thể đặt lại lời bài hát
