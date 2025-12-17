/**
 * 天達堂排班管理系統 - 行事曆服務
 */

const EventService = {
  /**
   * 取得所有活動
   */
  getAll: function() {
    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const events = data.slice(1).map(row => this._rowToObject(headers, row));

    return { success: true, data: events };
  },

  /**
   * 依 ID 取得活動
   */
  getById: function(eventId) {
    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: false, error: '找不到活動' };
    }

    const headers = data[0];
    const row = data.find((r, index) => index > 0 && r[0] === eventId);

    if (!row) {
      return { success: false, error: '找不到活動: ' + eventId };
    }

    return { success: true, data: this._rowToObject(headers, row) };
  },

  /**
   * 依月份取得活動
   */
  getByMonth: function(year, month) {
    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const dateIndex = headers.indexOf('國曆日期');

    const events = data.slice(1)
      .filter(row => {
        const eventDate = new Date(row[dateIndex]);
        return eventDate.getFullYear() === year &&
               eventDate.getMonth() + 1 === month;
      })
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: events };
  },

  /**
   * 取得日期範圍內的活動
   */
  getByDateRange: function(startDate, endDate) {
    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const dateIndex = headers.indexOf('國曆日期');
    const start = new Date(startDate);
    const end = new Date(endDate);

    const events = data.slice(1)
      .filter(row => {
        const eventDate = new Date(row[dateIndex]);
        return eventDate >= start && eventDate <= end;
      })
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: events };
  },

  /**
   * 依活動類型取得活動
   */
  getByType: function(eventType) {
    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const typeIndex = headers.indexOf('活動類型');
    const events = data.slice(1)
      .filter(row => row[typeIndex] === eventType)
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: events };
  },

  /**
   * 新增活動
   */
  create: function(event) {
    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    const eventId = generateId();
    const timestamp = getTimestamp();

    // 驗證必填欄位
    if (!event.name) {
      return { success: false, error: '活動名稱為必填欄位' };
    }
    if (!event.date) {
      return { success: false, error: '活動日期為必填欄位' };
    }

    // 處理農曆日期轉換
    let solarDate = event.date;
    let lunarDateStr = event.lunarDate || '';

    if (event.isLunar && event.lunarYear && event.lunarMonth && event.lunarDay) {
      const lunarResult = LunarCalendar.toSolar(
        event.lunarYear,
        event.lunarMonth,
        event.lunarDay,
        event.isLeapMonth || false
      );
      if (lunarResult.success) {
        solarDate = lunarResult.data.solarDate;
        lunarDateStr = `${event.lunarYear}年${event.lunarMonth}月${event.lunarDay}日`;
      }
    }

    const newRow = [
      eventId,
      event.name,
      solarDate,
      event.endDate || solarDate,
      lunarDateStr,
      event.type || '',
      event.priority || 5,
      event.shiftConfigId || '',
      event.notes || '',
      timestamp
    ];

    sheet.appendRow(newRow);

    return { success: true, data: { eventId: eventId } };
  },

  /**
   * 批次建立活動（高效能匯入用）
   *
   * @param {Array} events - 活動資料陣列
   * @param {boolean} skipDuplicates - 是否跳過重複（預設 true）
   * @returns {Object} { success, created, skipped, eventIdMap }
   */
  createBatch: function(events, skipDuplicates = true) {
    if (!events || events.length === 0) {
      return { success: true, created: 0, skipped: 0, eventIdMap: new Map() };
    }

    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    const timestamp = getTimestamp();
    let skipped = 0;

    // 載入現有活動（用於重複檢查和返回 eventIdMap）
    const eventIdMap = new Map();
    const existingData = sheet.getDataRange().getValues();
    if (existingData.length > 1) {
      const headers = existingData[0];
      const eventIdCol = headers.indexOf('EventID');
      const nameCol = headers.indexOf('活動名稱');
      const dateCol = headers.indexOf('日期');

      for (let i = 1; i < existingData.length; i++) {
        let dateStr = existingData[i][dateCol];
        if (dateStr instanceof Date) {
          dateStr = Utilities.formatDate(dateStr, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        }
        const key = dateStr + '|' + existingData[i][nameCol];
        eventIdMap.set(key, existingData[i][eventIdCol]);
      }
    }

    // 準備批次寫入的資料
    const newRows = [];
    const newEventIds = []; // 用於追蹤新建立的活動

    events.forEach(event => {
      // 驗證必填欄位
      if (!event.name || !event.date) {
        return;
      }

      const key = event.date + '|' + event.name;

      // 重複檢查
      if (skipDuplicates && eventIdMap.has(key)) {
        skipped++;
        return;
      }

      // 處理農曆日期轉換
      let solarDate = event.date;
      let lunarDateStr = event.lunarDate || '';

      if (event.isLunar && event.lunarYear && event.lunarMonth && event.lunarDay) {
        const lunarResult = LunarCalendar.toSolar(
          event.lunarYear,
          event.lunarMonth,
          event.lunarDay,
          event.isLeapMonth || false
        );
        if (lunarResult.success) {
          solarDate = lunarResult.data.solarDate;
          lunarDateStr = event.lunarYear + '年' + event.lunarMonth + '月' + event.lunarDay + '日';
        }
      }

      const eventId = generateId();
      eventIdMap.set(key, eventId); // 加入 map 供後續排班使用

      // 自動匹配班別（如果尚未設定）
      let venueId = event.shiftConfigId || '';
      if (!venueId) {
        const matchedVenue = matchVenueByName(event.name);
        if (matchedVenue) {
          venueId = matchedVenue;
        }
      }

      newRows.push([
        eventId,
        event.name,
        solarDate,
        event.endDate || solarDate,
        lunarDateStr,
        event.type || '',
        event.priority || 5,
        venueId,
        event.notes || '',
        timestamp
      ]);

      newEventIds.push({ key, eventId });
    });

    // 批次寫入
    if (newRows.length > 0) {
      const lastRow = sheet.getLastRow();
      sheet.getRange(lastRow + 1, 1, newRows.length, newRows[0].length).setValues(newRows);
    }

    return {
      success: true,
      created: newRows.length,
      skipped: skipped,
      eventIdMap: eventIdMap
    };
  },

  /**
   * 更新活動
   */
  update: function(eventId, event) {
    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    const data = sheet.getDataRange().getValues();
    const headers = data[0];

    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === eventId) {
        rowIndex = i;
        break;
      }
    }

    if (rowIndex === -1) {
      return { success: false, error: '找不到活動: ' + eventId };
    }

    // 更新各欄位
    if (event.name !== undefined) {
      sheet.getRange(rowIndex + 1, 2).setValue(event.name);
    }
    if (event.date !== undefined) {
      sheet.getRange(rowIndex + 1, 3).setValue(event.date);
    }
    if (event.endDate !== undefined) {
      sheet.getRange(rowIndex + 1, 4).setValue(event.endDate);
    }
    if (event.lunarDate !== undefined) {
      sheet.getRange(rowIndex + 1, 5).setValue(event.lunarDate);
    }
    if (event.type !== undefined) {
      sheet.getRange(rowIndex + 1, 6).setValue(event.type);
    }
    if (event.priority !== undefined) {
      sheet.getRange(rowIndex + 1, 7).setValue(event.priority);
    }
    if (event.shiftConfigId !== undefined) {
      sheet.getRange(rowIndex + 1, 8).setValue(event.shiftConfigId);
    }
    if (event.notes !== undefined) {
      sheet.getRange(rowIndex + 1, 9).setValue(event.notes);
    }

    return { success: true };
  },

  /**
   * 刪除活動
   */
  delete: function(eventId) {
    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    const data = sheet.getDataRange().getValues();

    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === eventId) {
        rowIndex = i;
        break;
      }
    }

    if (rowIndex === -1) {
      return { success: false, error: '找不到活動: ' + eventId };
    }

    sheet.deleteRow(rowIndex + 1);
    return { success: true };
  },

  /**
   * 從農曆建立重複活動
   */
  createRecurringLunarEvent: function(event, years) {
    const results = {
      success: 0,
      failed: 0,
      events: []
    };

    years.forEach(year => {
      const lunarResult = LunarCalendar.toSolar(
        year,
        event.lunarMonth,
        event.lunarDay,
        event.isLeapMonth || false
      );

      if (lunarResult.success) {
        const newEvent = {
          name: event.name,
          date: lunarResult.data.solarDate,
          lunarDate: `${year}年${event.lunarMonth}月${event.lunarDay}日`,
          type: event.type,
          priority: event.priority,
          shiftConfigId: event.shiftConfigId,
          notes: event.notes
        };

        const createResult = this.create(newEvent);
        if (createResult.success) {
          results.success++;
          results.events.push(createResult.data);
        } else {
          results.failed++;
        }
      } else {
        results.failed++;
      }
    });

    return { success: true, data: results };
  },

  /**
   * 取得特定日期的所有活動
   */
  getByDate: function(date) {
    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const dateIndex = headers.indexOf('國曆日期');
    const endDateIndex = headers.indexOf('結束日期');
    const targetDate = new Date(date);
    targetDate.setHours(0, 0, 0, 0);

    const events = data.slice(1)
      .filter(row => {
        const eventStart = new Date(row[dateIndex]);
        eventStart.setHours(0, 0, 0, 0);
        const eventEnd = row[endDateIndex] ? new Date(row[endDateIndex]) : eventStart;
        eventEnd.setHours(0, 0, 0, 0);

        return targetDate >= eventStart && targetDate <= eventEnd;
      })
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: events };
  },

  /**
   * 計算活動天數
   */
  getEventDays: function(eventId) {
    const result = this.getById(eventId);
    if (!result.success) {
      return { success: false, error: result.error };
    }

    const event = result.data;
    const startDate = new Date(event.date);
    const endDate = event.endDate ? new Date(event.endDate) : startDate;

    const days = Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24)) + 1;

    return { success: true, data: { days: days } };
  },

  /**
   * 批次更新活動類型
   */
  batchUpdateType: function(eventIds, newType) {
    if (!eventIds || eventIds.length === 0) {
      return { success: false, error: '請選擇要更新的活動' };
    }
    if (!newType) {
      return { success: false, error: '請指定活動類型' };
    }

    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    const data = sheet.getDataRange().getValues();
    const headers = data[0];
    const typeColIndex = headers.indexOf('活動類型') + 1; // 1-based for setValues

    let updated = 0;
    let notFound = 0;

    eventIds.forEach(eventId => {
      let rowIndex = -1;
      for (let i = 1; i < data.length; i++) {
        if (data[i][0] === eventId) {
          rowIndex = i + 1; // 1-based
          break;
        }
      }

      if (rowIndex > 0) {
        sheet.getRange(rowIndex, typeColIndex).setValue(newType);
        updated++;
      } else {
        notFound++;
      }
    });

    return {
      success: true,
      data: {
        updated: updated,
        notFound: notFound
      }
    };
  },

  /**
   * 取得所有活動類型（用於分類選單）
   */
  getAllTypes: function() {
    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const typeIndex = headers.indexOf('活動類型');

    const types = new Set();
    data.slice(1).forEach(row => {
      const type = row[typeIndex];
      if (type && String(type).trim()) {
        types.add(String(type).trim());
      }
    });

    // 預設類型列表
    const defaultTypes = ['法會', '禮節辦道', '輪值', '廚務', '服務', '其他'];
    defaultTypes.forEach(t => types.add(t));

    return { success: true, data: Array.from(types).sort() };
  },

  /**
   * 取得未分類的活動
   */
  getUnclassified: function() {
    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const typeIndex = headers.indexOf('活動類型');

    const events = data.slice(1)
      .filter(row => {
        const type = row[typeIndex];
        return !type || String(type).trim() === '' || String(type).trim() === '未分類';
      })
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: events };
  },

  /**
   * 將資料列轉換為物件
   */
  _rowToObject: function(headers, row) {
    const obj = {};

    const fieldMap = {
      'EventID': 'eventId',
      '活動名稱': 'name',
      '國曆日期': 'date',
      '結束日期': 'endDate',
      '農曆日期': 'lunarDate',
      '活動類型': 'type',
      '優先級': 'priority',
      '班別設定ID': 'shiftConfigId',
      '備註': 'notes',
      '建立時間': 'createdAt'
    };

    headers.forEach((header, index) => {
      let value = row[index];

      // 格式化日期
      if ((header === '國曆日期' || header === '結束日期') && value) {
        if (value instanceof Date) {
          value = Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        }
      }

      obj[fieldMap[header] || header] = value;
    });

    return obj;
  }
};
