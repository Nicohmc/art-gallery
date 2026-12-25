# 游於藝美術館

3D 方形展廳，操作方式與 [Prompt Gallery 美術館](https://nicohmc.github.io/prompt-gallery/) 相同。純靜態網站，不需要編譯。

## 開啟
- 這台電腦：在這個資料夾執行 `python3 serve.py`，再開 http://localhost:5191
- 同一個 Wi-Fi 的平板：`python3 serve.py --lan`

不能直接雙擊 `index.html`。影片從 Google Drive 播放，需要網路。

## 操作
- 左右拖曳、A／D 鍵：原地 360 度轉視角
- 滾輪、上下拖曳、上下鍵：沿走道走動，往你面對的方向前進
- 點一幅畫，或按左右鍵：靠近看；再按左右鍵沿著四面牆換隔壁一幅，上下鍵換上下排（手機左右滑、上下滑）
- 影片：走近後，直接按牆上螢幕的播放鍵；「放大播放」開大視窗
- 圓形箭頭：原地右轉 90 度
- Esc、點地板、「回到展廳」：退回走道
- 平面圖、「前往」選單、大廳的展廳指南：直接到某一間

## 換內容
- `data/works.json`：每件展品一筆。同一個 `category` 就是一間展廳，展廳數量改變時平面會自動重排
- 圖片：`image` 大圖、`thumb` 牆上小圖、`w` `h` 大圖的寬高、`big: 1` 單獨掛一大幅
- 影片：`video` 填 Google Drive 檔案 ID、`seconds` 秒數，`image` 是封面。檔案要維持「知道連結的任何人都能檢視」
- `data/drive-sources.local.json`：每件展品原始檔的 Google Drive ID，只留在這台電腦。原始掃描檔的標籤看得到學生姓名，不要上傳
- `museum.js` 最上方：展廳大小、牆色、門寬

## 公開前要確認
- 學生作品標籤上的班級、座號、姓名已經打上馬賽克；但照片和影片看得到學生的臉，公開前要有肖像同意
- `index.html` 設了 `noindex`，請搜尋引擎不要收錄

來源與授權見 `THIRD-PARTY.md`。
