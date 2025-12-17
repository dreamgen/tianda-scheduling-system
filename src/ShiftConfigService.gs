/**
 * 天達堂排班管理系統 - 班別設定服務
 */

const ShiftConfigService = {
  /**
   * 取得所有班別設定
   */
  getAll: function() {
    const sheet = getSheet(CONFIG.SHEETS.SHIFT_CONFIG);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const configs = data.slice(1).map(row => this._rowToObject(headers, row));

    return { success: true, data: configs };
  },

  /**
   * 依 ID 取得班別設定
   */
  getById: function(configId) {
    const sheet = getSheet(CONFIG.SHEETS.SHIFT_CONFIG);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: false, error: '找不到班別設定' };
    }

    const headers = data[0];
    const row = data.find((r, index) => index > 0 && r[0] === configId);

    if (!row) {
      return { success: false, error: '找不到班別設定: ' + configId };
    }

    return { success: true, data: this._rowToObject(headers, row) };
  },

  /**
   * 依班別代碼取得設定
   */
  getByCode: function(shiftCode) {
    const sheet = getSheet(CONFIG.SHEETS.SHIFT_CONFIG);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: false, error: '找不到班別設定' };
    }

    const headers = data[0];
    const codeIndex = headers.indexOf('班別代碼');
    const row = data.find((r, index) => index > 0 && r[codeIndex] === shiftCode);

    if (!row) {
      return { success: false, error: '找不到班別代碼: ' + shiftCode };
    }

    return { success: true, data: this._rowToObject(headers, row) };
  },

  /**
   * 新增班別設定
   */
  create: function(config) {
    const sheet = getSheet(CONFIG.SHEETS.SHIFT_CONFIG);
    const configId = generateId();

    // 驗證必填欄位
    if (!config.code) {
      return { success: false, error: '班別代碼為必填欄位' };
    }
    if (!config.name) {
      return { success: false, error: '班別名稱為必填欄位' };
    }

    // 檢查代碼是否重複
    const existing = this.getByCode(config.code);
    if (existing.success) {
      return { success: false, error: '班別代碼已存在: ' + config.code };
    }

    // 驗證性別需求格式
    let genderReqStr = '';
    if (config.genderReq) {
      if (typeof config.genderReq === 'object') {
        genderReqStr = JSON.stringify(config.genderReq);
      } else {
        genderReqStr = config.genderReq;
      }
    }

    const newRow = [
      configId,
      config.code,
      config.name,
      config.blockDays || 1,
      config.minReq || 1,
      genderReqStr,
      config.levelReq || '',
      config.description || ''
    ];

    sheet.appendRow(newRow);

    return { success: true, data: { configId: configId } };
  },

  /**
   * 更新班別設定
   */
  update: function(configId, config) {
    const sheet = getSheet(CONFIG.SHEETS.SHIFT_CONFIG);
    const data = sheet.getDataRange().getValues();

    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === configId) {
        rowIndex = i;
        break;
      }
    }

    if (rowIndex === -1) {
      return { success: false, error: '找不到班別設定: ' + configId };
    }

    // 更新各欄位
    if (config.code !== undefined) {
      sheet.getRange(rowIndex + 1, 2).setValue(config.code);
    }
    if (config.name !== undefined) {
      sheet.getRange(rowIndex + 1, 3).setValue(config.name);
    }
    if (config.blockDays !== undefined) {
      sheet.getRange(rowIndex + 1, 4).setValue(config.blockDays);
    }
    if (config.minReq !== undefined) {
      sheet.getRange(rowIndex + 1, 5).setValue(config.minReq);
    }
    if (config.genderReq !== undefined) {
      const genderReqStr = typeof config.genderReq === 'object'
        ? JSON.stringify(config.genderReq)
        : config.genderReq;
      sheet.getRange(rowIndex + 1, 6).setValue(genderReqStr);
    }
    if (config.levelReq !== undefined) {
      sheet.getRange(rowIndex + 1, 7).setValue(config.levelReq);
    }
    if (config.description !== undefined) {
      sheet.getRange(rowIndex + 1, 8).setValue(config.description);
    }

    return { success: true };
  },

  /**
   * 刪除班別設定
   */
  delete: function(configId) {
    const sheet = getSheet(CONFIG.SHEETS.SHIFT_CONFIG);
    const data = sheet.getDataRange().getValues();

    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === configId) {
        rowIndex = i;
        break;
      }
    }

    if (rowIndex === -1) {
      return { success: false, error: '找不到班別設定: ' + configId };
    }

    sheet.deleteRow(rowIndex + 1);
    return { success: true };
  },

  /**
   * 檢查使用者是否符合班別資格
   */
  checkUserEligibility: function(userId, configId) {
    const configResult = this.getById(configId);
    if (!configResult.success) {
      return { success: false, error: configResult.error };
    }

    const userResult = UserService.getById(userId);
    if (!userResult.success) {
      return { success: false, error: userResult.error };
    }

    const config = configResult.data;
    const user = userResult.data;
    const issues = [];

    // 檢查資歷要求
    if (config.levelReq) {
      const levelCheck = UserService.checkClassLevel(userId, config.levelReq);
      if (!levelCheck.eligible) {
        issues.push({
          type: 'level',
          message: `資歷不足：需要${config.levelReq}，使用者為${user.classLevel}`
        });
      }
    }

    // 檢查性別要求（如果有特定性別需求的話）
    if (config.genderReq) {
      const genderReq = config.genderReq;
      // 性別需求會在排班時檢查總數，這裡只返回使用者性別資訊
    }

    return {
      success: true,
      eligible: issues.length === 0,
      issues: issues,
      user: user,
      config: config
    };
  },

  /**
   * 將資料列轉換為物件
   */
  _rowToObject: function(headers, row) {
    const obj = {};

    const fieldMap = {
      'ShiftConfigID': 'configId',
      '班別代碼': 'code',
      '班別名稱': 'name',
      '連續天數': 'blockDays',
      '最低人數': 'minReq',
      '性別需求': 'genderReq',
      '資歷要求': 'levelReq',
      '說明': 'description'
    };

    headers.forEach((header, index) => {
      let value = row[index];

      // 解析 JSON 欄位
      if (header === '性別需求' && value) {
        try {
          value = JSON.parse(value);
        } catch (e) {
          // 保持原值
        }
      }

      obj[fieldMap[header] || header] = value;
    });

    return obj;
  }
};
