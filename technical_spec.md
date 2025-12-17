# 天達堂排班管理系統 - 技術規格書

## 1. 系統概述 (System Overview)

本系統為「天達堂」專用的志工排班管理平台，旨在自動化與優化繁瑣的人員排班流程。系統基於 Google Apps Script (GAS) 開發，結合 Google Sheets 作為資料庫，提供 Web 介面供管理員與志工使用。

### 1.1 核心功能
*   **自動化排班**: 採用瀑布式演算法，依據優先權自動分配人員。
*   **人員管理**: 管理志工資料、技能、資歷與性別。
*   **行事曆管理**: 支援國曆/農曆活動建立與管理。
*   **換班市集**: 提供志工自主換班的媒合平台。
*   **LINE 通知**: 整合 LINE Notify 發送排班提醒。

## 2. 系統架構 (System Architecture)

採用 Serverless 架構，完全託管於 Google Cloud Platform (透過 Apps Script)。

*   **前端 (Frontend)**: HTML5, CSS3, JavaScript (SPA 架構)。
*   **後端 (Backend)**: Google Apps Script (`doGet`, `doPost`)。
*   **資料庫 (Database)**: Google Sheets (作為關聯式資料庫使用)。

### 2.1 檔案結構
*   `Code.gs`: 應用程式入口，處理 HTTP 請求 (`doGet`, `doPost`) 與全域設定。
*   `index.html`: 主頁面結構。
*   `styles.html`: CSS 樣式定義。
*   `scripts.html`: 前端邏輯處理。
*   `*Service.gs`: 各模組的商業邏輯 (如 `UserService`, `EventService`)。
*   `SchedulingEngine.gs`: 核心排班演算法。

## 3. 資料庫設計 (Database Design)

系統使用 Google Sheets 的多個工作表儲存資料。

### 3.1 人員資料 (Users)
| 欄位 | 類型 | 說明 |
|------|------|------|
| UserID | UUID | 唯一識別碼 |
| 姓名 | String | 人員姓名 |
| 類型 | String | 人員類型 |
| 性別 | Char | M (乾道) / F (坤道) |
| 班程資歷 | String | 新民班/至善班/講師/點傳師等 |
| 電話 | String | |
| LineID | String | |
| 區域 | String | 所屬區域 (如: 內湖, 三重) |
| 技能 | JSON | 具備技能列表 |
| 家庭ID | UUID | 用於共乘綁定 |
| 狀態 | String | 在職/暫停 |

### 3.2 行事曆 (Events)
| 欄位 | 類型 | 說明 |
|------|------|------|
| EventID | UUID | 唯一識別碼 |
| 活動名稱 | String | |
| 國曆日期 | Date | YYYY-MM-DD |
| 結束日期 | Date | |
| 農曆日期 | String | |
| 活動類型 | Integer | 1:廚務, 2:輪值, 3:服務, 4:禮節 |
| 優先級 | Integer | 同活動類型 |

### 3.3 排班資料 (Assignments)
| 欄位 | 類型 | 說明 |
|------|------|------|
| AssignmentID | UUID | |
| EventID | UUID | FK -> Events |
| UserID | UUID | FK -> Users |
| 角色 | String | 擔任職務 |
| 狀態 | String | 待確認/已確認/待換班 |
| 鎖定來源 | String | 用於識別鎖定群組 |

### 3.4 班別設定 (Shift_Config)
定義各班別的規則，如所需人數、性別比例、資歷要求。

## 4. API 介面 (API Reference)

前端透過 `google.script.run` 非同步呼叫後端函數，資料交換格式為 JSON。

### 4.1 通用回應格式
```json
{
  "success": true,
  "data": { ... },
  "error": "錯誤訊息 (僅在 success 為 false 時)"
}
```

### 4.2 主要 API Action (`doPost`)

#### 人員管理
*   `getUsers`: 取得所有人員列表。
*   `createUser`: 新增人員 `{user: Object}`。
*   `updateUser`: 更新人員 `{userId: String, user: Object}`。

#### 行事曆
*   `getEventsByMonth`: 取得指定月份活動 `{year: Int, month: Int}`。
*   `createEvent`: 新增活動。

#### 排班作業
*   `runScheduling`: 執行自動排班 `{year: Int, month: Int}`。
    *   回傳: 排班統計與警告訊息。
*   `getScheduleData`: 取得排班檢視資料 (活動 + 排班明細)。

#### 換班功能
*   `getSwapMarketplace`: 取得可認領的換班申請。
*   `requestSwap`: 提出換班申請。

## 5. 核心演算法 (Core Algorithms)

### 5.1 瀑布式排班 (Waterfall Scheduling)
系統依照以下優先順序進行排班，確保高優先級任務優先佔用人力資源：

1.  **廚務組 (Kitchen)**:
    *   最高優先級。
    *   支援「連續多日鎖定」: 同一組人需負責連續多日的活動 (如法會)。
2.  **輪值 (Duty)**:
    *   分為「會館輪值」與「道院輪值」。
    *   會館輪值通常以 3 天為一單位進行區塊鎖定。
3.  **服務組 (Service)**:
    *   一般現場服務人員。
    *   檢核最低人數需求。
4.  **禮節組 (Ritual)**:
    *   最複雜的邏輯。
    *   **性別配對**: 需嚴格遵守乾坤比例 (如有些職位需 1乾1坤)。
    *   **資歷檢核**: 特守職位需特定資歷 (如「三寶講述」需講師以上)。

### 5.2 衝突檢測
*   同一人同日不可重複排班。
*   排除「暫停服務」狀態的人員。

## 6. 安全性與權限
*   Web App 部署權限設定為 `Execute as: Me (Owner)`, `Access: Anyone` 或限定組織內。
*   建議透過 Spreadsheet 的保護工作表功能限制直接存取資料庫。
