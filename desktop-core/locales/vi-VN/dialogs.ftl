### Hộp thoại, nút xác nhận và hướng dẫn.

dialog-clear-cache-title = Xóa bộ nhớ đệm?
dialog-cache-freed-size = Giải phóng { $size } dung lượng.
dialog-cache-frees-space = Giải phóng dung lượng ổ đĩa.
dialog-delete-playlist-title = Xóa danh sách phát?
dialog-delete-playlist = Xóa danh sách phát
dialog-delete-upload-title = Xóa bản nhạc tải lên?
dialog-delete-upload = Xóa bản tải lên
dialog-name = Tên
dialog-my-playlist = Playlist của tôi
dialog-search-playlists = Tìm trong danh sách phát của bạn
dialog-private-desc = Riêng tư · chỉ mình bạn xem được
dialog-playlist-name = Tên danh sách phát
dialog-description = Mô tả
dialog-optional-description = Thêm mô tả (không bắt buộc)
dialog-visibility = Quyền hiển thị
dialog-private = Riêng tư
dialog-unlisted = Không công khai
dialog-public = Công khai
dialog-visibility-prompt = Giữ nguyên. Chọn một mục để thay đổi quyền xem.
dialog-turn-off = Tắt
dialog-stop-collaboration = Tắt chế độ cộng tác?
dialog-stop-collaboration-desc = Những người cộng tác sẽ bị gỡ khỏi danh sách phát, nhưng các bài hát họ đã thêm vẫn được giữ lại.
dialog-collaboration-allow = Người cộng tác có thể thêm bài hát.
dialog-collaboration-allow-private = Người cộng tác có thể thêm bài hát. Playlist riêng tư này sẽ chuyển sang Không công khai.
dialog-new-collaborators = Cho phép người cộng tác mới
dialog-new-collaborators-desc = Tắt mục này để ngừng cho người mới tham gia qua liên kết.
dialog-copy-invite = Sao chép liên kết mời
dialog-invite-copied = Đã sao chép liên kết mời. Bất kỳ ai mở liên kết đều có thể thêm bài hát.
dialog-invite-instructions = Gửi liên kết này cho bạn bè để cùng đóng góp bài hát qua YouTube Music.
dialog-invites-off = Người mới hiện không thể tham gia. Hãy bật Cho phép người cộng tác mới để lấy liên kết mời.
dialog-collaborators = Người cộng tác
dialog-no-collaborators = Chưa có ai tham gia.
dialog-no-credits = YouTube Music không có thông tin ghi nhận tác giả cho mục này (chỉ hỗ trợ bài hát, không hỗ trợ video).
dialog-credits-failed = Không thể tải thông tin ghi nhận tác giả.
dialog-delete-playlist-body = “{ $title }” sẽ bị xóa khỏi thư viện YouTube Music của bạn. Thao tác này không thể hoàn tác.
dialog-delete-upload-body = “{ $title }” sẽ bị xóa khỏi nhạc tải lên trên YouTube Music. Thao tác này không thể hoàn tác.
dialog-download-count = Tải về ({ $count })
dialog-edit-playlist = Chỉnh sửa danh sách phát
dialog-picture = Ảnh bìa
dialog-change-picture = Đổi ảnh bìa
dialog-remove-picture = Gỡ ảnh
dialog-download-body = Số bài cần tải về: { $count }. Quá trình tải chạy nền và ưu tiên bài đang phát trước.
dialog-download-collection-body = Số bài cần tải từ “{ $title }”: { $count }. Quá trình tải chạy nền và ưu tiên bài đang phát trước.
dialog-add-duplicates-title = Bài hát đã có trong playlist
dialog-add-duplicates-some = Một số bài hát đã có sẵn trong “{ $title }”. Bạn vẫn muốn thêm chứ?
dialog-add-duplicates-body =
    { $count ->
        [one] “{ $songs }” đã có sẵn trong “{ $title }”. Bạn vẫn muốn thêm chứ?
       *[other] { $more ->
            [0] { $count } bài hát này đã có trong “{ $title }”: { $songs }. Bạn vẫn muốn thêm chứ?
           *[other] { $count } bài hát này đã có trong “{ $title }”: { $songs } và { $more } bài khác. Bạn vẫn muốn thêm chứ?
        }
    }
dialog-add-anyway = Vẫn thêm
dialog-skip-duplicates = Bỏ qua bài trùng
dialog-lyrics-title = Tìm kiếm lời bài hát
dialog-lyrics-field-title = Tiêu đề
dialog-lyrics-hint-title = Tên bài hát
dialog-lyrics-field-artist = Nghệ sĩ
dialog-lyrics-hint-artist = Tên nghệ sĩ
dialog-lyrics-field-album = Album
dialog-lyrics-hint-album = Không bắt buộc
dialog-lyrics-field-duration = Thời lượng
dialog-lyrics-hint-duration = VD: 3:45
dialog-lyrics-search = Tìm kiếm
dialog-lyrics-import = Nhập từ tệp…
dialog-lyrics-searching = Đang tìm…
dialog-lyrics-no-results = Không tìm thấy lời bài hát. Hãy thử chỉnh lại tên bài/nghệ sĩ hoặc nhập tệp lời từ máy.
dialog-lyrics-import-empty = Tệp này không chứa lời bài hát hợp lệ.
dialog-lyrics-import-failed = Không thể đọc tệp: { $error }
dialog-lyrics-import-too-large = Tệp quá lớn để làm lời bài hát (vượt quá { $limit } MB).
dialog-lyrics-import-not-utf8 = Tệp không phải văn bản UTF-8 hoặc UTF-16 nên không thể đọc làm lời bài hát.
dialog-lyrics-search-failed = Không thể kết nối tới dịch vụ lời bài hát. Hãy kiểm tra mạng và thử lại.
dialog-lyrics-file-filter = Lời bài hát
lyrics-source-local-file = Tệp cục bộ
dialog-lyrics-lines = { $count ->
   *[other] { $count } dòng
}

dialog-export-playlist = Xuất danh sách phát
dialog-export-csv = Lưu dạng CSV…
dialog-export-json = Lưu dạng JSON…
dialog-export-extension = Vui lòng dùng phần mở rộng .{ $extension } cho định dạng này.
