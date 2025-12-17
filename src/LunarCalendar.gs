/**
 * 天達堂排班管理系統 - 農曆引擎
 *
 * 農曆/國曆轉換功能
 */

const LunarCalendar = {
  // 農曆資料（1900-2100年）
  // 每年用16進位表示，前4位表示閏月月份（0表示無閏月），後12位表示每月大小月（1=大月30天，0=小月29天）
  LUNAR_INFO: [
    0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2, // 1900-1909
    0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977, // 1910-1919
    0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970, // 1920-1929
    0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950, // 1930-1939
    0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557, // 1940-1949
    0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0, // 1950-1959
    0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0, // 1960-1969
    0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6, // 1970-1979
    0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570, // 1980-1989
    0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x055c0, 0x0ab60, 0x096d5, 0x092e0, // 1990-1999
    0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5, // 2000-2009
    0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930, // 2010-2019
    0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530, // 2020-2029
    0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45, // 2030-2039
    0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0, // 2040-2049
    0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0, // 2050-2059
    0x0a2e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4, // 2060-2069
    0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0, // 2070-2079
    0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160, // 2080-2089
    0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252, // 2090-2099
    0x0d520  // 2100
  ],

  // 節氣資料
  SOLAR_TERMS: [
    '小寒', '大寒', '立春', '雨水', '驚蟄', '春分',
    '清明', '穀雨', '立夏', '小滿', '芒種', '夏至',
    '小暑', '大暑', '立秋', '處暑', '白露', '秋分',
    '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'
  ],

  // 天干
  HEAVENLY_STEMS: ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'],

  // 地支
  EARTHLY_BRANCHES: ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'],

  // 生肖
  ZODIAC: ['鼠', '牛', '虎', '兔', '龍', '蛇', '馬', '羊', '猴', '雞', '狗', '豬'],

  // 農曆月份
  LUNAR_MONTHS: ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '臘'],

  // 農曆日期
  LUNAR_DAYS: [
    '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
  ],

  /**
   * 取得農曆年的總天數
   */
  getLunarYearDays: function(year) {
    let sum = 348;
    for (let i = 0x8000; i > 0x8; i >>= 1) {
      sum += (this.LUNAR_INFO[year - 1900] & i) ? 1 : 0;
    }
    return sum + this.getLeapMonthDays(year);
  },

  /**
   * 取得農曆年閏月的天數
   */
  getLeapMonthDays: function(year) {
    if (this.getLeapMonth(year)) {
      return (this.LUNAR_INFO[year - 1900] & 0x10000) ? 30 : 29;
    }
    return 0;
  },

  /**
   * 取得農曆年閏月月份（1-12），0表示無閏月
   */
  getLeapMonth: function(year) {
    return this.LUNAR_INFO[year - 1900] & 0xf;
  },

  /**
   * 取得農曆某月的天數
   */
  getLunarMonthDays: function(year, month) {
    return (this.LUNAR_INFO[year - 1900] & (0x10000 >> month)) ? 30 : 29;
  },

  /**
   * 農曆轉國曆
   */
  toSolar: function(lunarYear, lunarMonth, lunarDay, isLeap) {
    try {
      if (lunarYear < 1900 || lunarYear > 2100) {
        return { success: false, error: '年份超出範圍（1900-2100）' };
      }

      // 計算農曆日期距離1900年正月初一的天數
      let offset = 0;

      // 加上完整年份的天數
      for (let y = 1900; y < lunarYear; y++) {
        offset += this.getLunarYearDays(y);
      }

      // 取得閏月
      const leapMonth = this.getLeapMonth(lunarYear);
      let isAfterLeap = false;

      // 加上完整月份的天數
      for (let m = 1; m < lunarMonth; m++) {
        // 如果有閏月且當前月份大於閏月
        if (leapMonth > 0 && m === leapMonth) {
          offset += this.getLeapMonthDays(lunarYear);
          isAfterLeap = true;
        }
        offset += this.getLunarMonthDays(lunarYear, m);
      }

      // 如果是閏月
      if (isLeap && leapMonth === lunarMonth) {
        offset += this.getLunarMonthDays(lunarYear, lunarMonth);
      }

      // 加上日期
      offset += lunarDay - 1;

      // 1900年正月初一是1900年1月31日
      const baseDate = new Date(1900, 0, 31);
      const solarDate = new Date(baseDate.getTime() + offset * 24 * 60 * 60 * 1000);

      return {
        success: true,
        data: {
          solarYear: solarDate.getFullYear(),
          solarMonth: solarDate.getMonth() + 1,
          solarDay: solarDate.getDate(),
          solarDate: Utilities.formatDate(solarDate, Session.getScriptTimeZone(), 'yyyy-MM-dd')
        }
      };
    } catch (e) {
      return { success: false, error: e.message };
    }
  },

  /**
   * 國曆轉農曆
   */
  toLunar: function(solarYear, solarMonth, solarDay) {
    try {
      if (solarYear < 1900 || solarYear > 2100) {
        return { success: false, error: '年份超出範圍（1900-2100）' };
      }

      const baseDate = new Date(1900, 0, 31);
      const targetDate = new Date(solarYear, solarMonth - 1, solarDay);
      let offset = Math.floor((targetDate - baseDate) / (24 * 60 * 60 * 1000));

      let lunarYear = 1900;
      let lunarMonth = 1;
      let lunarDay = 1;
      let isLeap = false;

      // 計算農曆年
      let yearDays;
      while (lunarYear < 2100 && offset > 0) {
        yearDays = this.getLunarYearDays(lunarYear);
        if (offset < yearDays) break;
        offset -= yearDays;
        lunarYear++;
      }

      // 計算農曆月
      const leapMonth = this.getLeapMonth(lunarYear);
      let monthDays;

      for (lunarMonth = 1; lunarMonth <= 12; lunarMonth++) {
        // 閏月
        if (leapMonth > 0 && lunarMonth === leapMonth + 1 && !isLeap) {
          lunarMonth--;
          isLeap = true;
          monthDays = this.getLeapMonthDays(lunarYear);
        } else {
          monthDays = this.getLunarMonthDays(lunarYear, lunarMonth);
        }

        if (offset < monthDays) break;

        offset -= monthDays;

        if (isLeap && lunarMonth === leapMonth + 1) {
          isLeap = false;
        }
      }

      lunarDay = offset + 1;

      // 天干地支
      const ganZhi = this.getGanZhi(lunarYear);
      const zodiac = this.getZodiac(lunarYear);

      return {
        success: true,
        data: {
          lunarYear: lunarYear,
          lunarMonth: lunarMonth,
          lunarDay: lunarDay,
          isLeap: isLeap,
          lunarMonthName: (isLeap ? '閏' : '') + this.LUNAR_MONTHS[lunarMonth - 1] + '月',
          lunarDayName: this.LUNAR_DAYS[lunarDay - 1],
          ganZhi: ganZhi,
          zodiac: zodiac,
          lunarDateStr: `${ganZhi}年${isLeap ? '閏' : ''}${this.LUNAR_MONTHS[lunarMonth - 1]}月${this.LUNAR_DAYS[lunarDay - 1]}`
        }
      };
    } catch (e) {
      return { success: false, error: e.message };
    }
  },

  /**
   * 取得天干地支
   */
  getGanZhi: function(lunarYear) {
    const gan = this.HEAVENLY_STEMS[(lunarYear - 4) % 10];
    const zhi = this.EARTHLY_BRANCHES[(lunarYear - 4) % 12];
    return gan + zhi;
  },

  /**
   * 取得生肖
   */
  getZodiac: function(lunarYear) {
    return this.ZODIAC[(lunarYear - 4) % 12];
  },

  /**
   * 取得節氣
   */
  getSolarTerm: function(year, month, day) {
    // 簡化版本，返回該月的兩個節氣
    const termIndex = (month - 1) * 2;
    return {
      success: true,
      data: {
        term1: this.SOLAR_TERMS[termIndex],
        term2: this.SOLAR_TERMS[termIndex + 1]
      }
    };
  },

  /**
   * 批次轉換農曆日期
   */
  batchToSolar: function(dates) {
    return dates.map(date => {
      const result = this.toSolar(date.lunarYear, date.lunarMonth, date.lunarDay, date.isLeap);
      return {
        input: date,
        output: result.success ? result.data : null,
        error: result.error
      };
    });
  },

  /**
   * 取得特定國曆年份的農曆年度起迄
   */
  getLunarYearRange: function(lunarYear) {
    // 農曆年初一
    const startResult = this.toSolar(lunarYear, 1, 1, false);
    // 農曆年除夕
    const lastMonth = this.getLeapMonth(lunarYear) ? 13 : 12;
    const actualLastMonth = this.getLeapMonth(lunarYear) && this.getLeapMonth(lunarYear) === 12 ? 12 : 12;
    const lastDay = this.getLunarMonthDays(lunarYear, 12);
    const endResult = this.toSolar(lunarYear, 12, lastDay, false);

    return {
      success: true,
      data: {
        lunarYear: lunarYear,
        startDate: startResult.success ? startResult.data.solarDate : null,
        endDate: endResult.success ? endResult.data.solarDate : null
      }
    };
  }
};
