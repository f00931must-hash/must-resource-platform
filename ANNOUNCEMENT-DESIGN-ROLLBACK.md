# 公告前台版型回溯

套用日期：2026-12-09。
備份分支：backup/before-purple-page-turn-20261209
備份提交：96f37634897d11eb3fe30bd5a3b20962a35b31ed

本次只修改 frontend/index.html、frontend/css/front.css、frontend/js/front.js。
需要回溯時，從備份提交還原這三個檔案，提交至 main 並等待 Pages 發布。不要覆蓋整個儲存庫，以免影響後續其他更新。

沒有修改 Firebase 設定、安全規則、公告資料、附件、管理後台或 PDF 檢視器。翻頁使用目前篩選排序後的已發布且未截止公告，不會額外讀寫資料。
