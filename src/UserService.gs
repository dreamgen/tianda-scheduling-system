/**
 * 天達堂排班管理系統 - 人員管理服務
 */

const UserService = {
  /**
   * 取得所有人員
   */
  getAll: function() {
    const sheet = getSheet(CONFIG.SHEETS.USERS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const users = data.slice(1).map(row => this._rowToObject(headers, row));

    return { success: true, data: users };
  },

  /**
   * 依 ID 取得人員
   */
  getById: function(userId) {
    const sheet = getSheet(CONFIG.SHEETS.USERS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: false, error: '找不到人員' };
    }

    const headers = data[0];
    const row = data.find((r, index) => index > 0 && r[0] === userId);

    if (!row) {
      return { success: false, error: '找不到人員: ' + userId };
    }

    return { success: true, data: this._rowToObject(headers, row) };
  },

  /**
   * 依區域取得人員
   */
  getByRegion: function(region) {
    const sheet = getSheet(CONFIG.SHEETS.USERS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const regionIndex = headers.indexOf('區域');
    const users = data.slice(1)
      .filter(row => row[regionIndex] === region)
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: users };
  },

  /**
   * 依技能取得人員
   */
  getBySkill: function(skill) {
    const sheet = getSheet(CONFIG.SHEETS.USERS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const skillIndex = headers.indexOf('技能');
    const users = data.slice(1)
      .filter(row => {
        try {
          const skills = JSON.parse(row[skillIndex] || '[]');
          return skills.includes(skill);
        } catch (e) {
          return false;
        }
      })
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: users };
  },

  /**
   * 依資歷等級篩選人員（符合最低資歷要求）
   */
  getByMinClassLevel: function(minLevel) {
    const sheet = getSheet(CONFIG.SHEETS.USERS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const levelIndex = headers.indexOf('班程資歷');
    const minLevelOrder = CONFIG.CLASS_LEVELS.indexOf(minLevel);

    const users = data.slice(1)
      .filter(row => {
        const userLevel = row[levelIndex];
        const userLevelOrder = CONFIG.CLASS_LEVELS.indexOf(userLevel);
        return userLevelOrder >= minLevelOrder;
      })
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: users };
  },

  /**
   * 依性別取得人員
   */
  getByGender: function(gender) {
    const sheet = getSheet(CONFIG.SHEETS.USERS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const genderIndex = headers.indexOf('性別');
    const users = data.slice(1)
      .filter(row => row[genderIndex] === gender)
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: users };
  },

  /**
   * 新增人員
   */
  create: function(user) {
    const sheet = getSheet(CONFIG.SHEETS.USERS);
    const userId = generateId();
    const timestamp = getTimestamp();

    // 驗證必填欄位
    if (!user.name) {
      return { success: false, error: '姓名為必填欄位' };
    }

    // 類型：一般人員、班別、區域
    const userType = user.type || '一般人員';

    // 虛擬人員（班別/區域）不需要性別
    if (userType === '一般人員') {
      if (!user.gender || !['M', 'F'].includes(user.gender)) {
        return { success: false, error: '性別為必填欄位，需為 M（乾道）或 F（坤道）' };
      }
    }

    const newRow = [
      userId,
      user.name,
      userType,  // 新增類型欄位
      user.gender || '',
      user.classLevel || (userType === '班別' ? user.name : ''),
      user.phone || '',
      user.lineId || '',
      user.region || (userType === '區域' ? user.name : ''),
      JSON.stringify(user.skills || []),
      user.familyId || '',
      user.status || '在職',
      timestamp,
      timestamp
    ];

    sheet.appendRow(newRow);

    return { success: true, data: { userId: userId } };
  },

  /**
   * 更新人員
   */
  update: function(userId, user) {
    const sheet = getSheet(CONFIG.SHEETS.USERS);
    const data = sheet.getDataRange().getValues();
    const headers = data[0];

    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === userId) {
        rowIndex = i;
        break;
      }
    }

    if (rowIndex === -1) {
      return { success: false, error: '找不到人員: ' + userId };
    }

    const timestamp = getTimestamp();

    // 更新各欄位
    if (user.name !== undefined) {
      sheet.getRange(rowIndex + 1, 2).setValue(user.name);
    }
    if (user.gender !== undefined) {
      if (!['M', 'F'].includes(user.gender)) {
        return { success: false, error: '性別需為 M（乾道）或 F（坤道）' };
      }
      sheet.getRange(rowIndex + 1, 3).setValue(user.gender);
    }
    if (user.classLevel !== undefined) {
      sheet.getRange(rowIndex + 1, 4).setValue(user.classLevel);
    }
    if (user.phone !== undefined) {
      sheet.getRange(rowIndex + 1, 5).setValue(user.phone);
    }
    if (user.lineId !== undefined) {
      sheet.getRange(rowIndex + 1, 6).setValue(user.lineId);
    }
    if (user.region !== undefined) {
      sheet.getRange(rowIndex + 1, 7).setValue(user.region);
    }
    if (user.skills !== undefined) {
      sheet.getRange(rowIndex + 1, 8).setValue(JSON.stringify(user.skills));
    }
    if (user.familyId !== undefined) {
      sheet.getRange(rowIndex + 1, 9).setValue(user.familyId);
    }
    if (user.status !== undefined) {
      sheet.getRange(rowIndex + 1, 10).setValue(user.status);
    }

    // 更新時間戳
    sheet.getRange(rowIndex + 1, 12).setValue(timestamp);

    return { success: true };
  },

  /**
   * 刪除人員（軟刪除，改為暫停服務）
   */
  delete: function(userId) {
    return this.update(userId, { status: '暫停服務' });
  },

  /**
   * 取得家庭成員
   */
  getFamilyMembers: function(familyId) {
    if (!familyId) {
      return { success: true, data: [] };
    }

    const sheet = getSheet(CONFIG.SHEETS.USERS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const familyIndex = headers.indexOf('家庭ID');
    const users = data.slice(1)
      .filter(row => row[familyIndex] === familyId)
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: users };
  },

  /**
   * 檢查人員資歷是否符合要求
   */
  checkClassLevel: function(userId, requiredLevel) {
    const result = this.getById(userId);
    if (!result.success) {
      return { success: false, eligible: false, error: result.error };
    }

    const user = result.data;
    const userLevelOrder = CONFIG.CLASS_LEVELS.indexOf(user.classLevel);
    const requiredLevelOrder = CONFIG.CLASS_LEVELS.indexOf(requiredLevel);

    if (requiredLevelOrder === -1) {
      return { success: true, eligible: true }; // 無資歷要求
    }

    return {
      success: true,
      eligible: userLevelOrder >= requiredLevelOrder,
      userLevel: user.classLevel,
      requiredLevel: requiredLevel
    };
  },

  /**
   * 將資料列轉換為物件
   */
  _rowToObject: function(headers, row) {
    const obj = {};
    headers.forEach((header, index) => {
      let value = row[index];

      // 解析 JSON 欄位
      if (header === '技能') {
        try {
          value = JSON.parse(value || '[]');
        } catch (e) {
          value = [];
        }
      }

      // 轉換欄位名稱
      const fieldMap = {
        'UserID': 'userId',
        '姓名': 'name',
        '類型': 'type',
        '性別': 'gender',
        '班程資歷': 'classLevel',
        '電話': 'phone',
        'LineID': 'lineId',
        '區域': 'region',
        '技能': 'skills',
        '家庭ID': 'familyId',
        '狀態': 'status',
        '建立時間': 'createdAt',
        '更新時間': 'updatedAt'
      };

      obj[fieldMap[header] || header] = value;
    });
    return obj;
  },

  /**
   * 依名稱和類型查找人員
   */
  findByNameAndType: function(name, type) {
    const sheet = getSheet(CONFIG.SHEETS.USERS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: false, error: '找不到人員' };
    }

    const headers = data[0];
    const nameIndex = headers.indexOf('姓名');
    const typeIndex = headers.indexOf('類型');

    const row = data.find((r, index) => {
      return index > 0 &&
             r[nameIndex] === name &&
             r[typeIndex] === type;
    });

    if (!row) {
      return { success: false, error: '找不到人員' };
    }

    return { success: true, data: this._rowToObject(headers, row) };
  },

  /**
   * 建立或取得虛擬人員（區域/班別）
   * 如果已存在則返回既有的，否則新建
   */
  getOrCreateVirtualUser: function(name, type) {
    // 驗證類型
    if (!['區域', '班別'].includes(type)) {
      return { success: false, error: '虛擬人員類型必須是「區域」或「班別」' };
    }

    // 先查找是否已存在
    const findResult = this.findByNameAndType(name, type);
    if (findResult.success) {
      return { success: true, data: findResult.data, created: false };
    }

    // 不存在則新建
    const createResult = this.create({
      name: name,
      type: type,
      status: '在職'
    });

    if (!createResult.success) {
      return createResult;
    }

    // 返回新建的人員資料
    const getResult = this.getById(createResult.data.userId);
    if (getResult.success) {
      return { success: true, data: getResult.data, created: true };
    }

    return { success: false, error: '建立虛擬人員後無法取得資料' };
  },

  /**
   * 批次匯入人員（從 CSV/Excel）
   */
  importFromArray: function(dataArray) {
    const results = {
      success: 0,
      failed: 0,
      errors: []
    };

    dataArray.forEach((row, index) => {
      const user = {
        name: row['姓名'] || row['name'],
        gender: row['性別'] || row['gender'],
        classLevel: row['班程資歷'] || row['classLevel'] || '新民班',
        phone: row['電話'] || row['phone'] || '',
        lineId: row['LineID'] || row['lineId'] || '',
        region: row['區域'] || row['region'] || '',
        skills: row['技能'] || row['skills'] || [],
        familyId: row['家庭ID'] || row['familyId'] || '',
        status: row['狀態'] || row['status'] || '在職'
      };

      const result = this.create(user);
      if (result.success) {
        results.success++;
      } else {
        results.failed++;
        results.errors.push({
          row: index + 1,
          error: result.error,
          data: user
        });
      }
    });

    return { success: true, data: results };
  }
};
