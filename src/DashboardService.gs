/**
 * 天達堂排班管理系統 - 儀表板服務
 *
 * 提供排班進度儀表板功能：
 * - 各組完成度
 * - 人力缺口警示
 * - 性別缺口警示
 * - 出席確認統計
 *
 * 效能優化：所有資料只讀取一次，在記憶體中查詢
 */

const DashboardService = {
  /**
   * 取得儀表板資料（優化版：只讀取一次資料）
   */
  getData: function(year, month) {
    // 一次性載入所有需要的資料
    const cache = this._loadAllData(year, month);

    if (!cache.success) {
      return { success: false, error: cache.error };
    }

    const data = {
      overview: this._getOverview(cache),
      categoryProgress: this._getCategoryProgress(cache),
      shortages: this._getShortages(cache),
      confirmationStats: this._getConfirmationStats(cache),
      upcomingEvents: this._getUpcomingEvents(cache),
      swapRequests: this._getSwapRequestsStats()
    };

    return { success: true, data: data };
  },

  /**
   * 一次性載入所有資料（效能優化核心）
   */
  _loadAllData: function(year, month) {
    // 載入事件
    const eventsResult = EventService.getByMonth(year, month);
    if (!eventsResult.success) {
      return { success: false, error: eventsResult.error };
    }
    const events = eventsResult.data;
    const eventIds = events.map(e => e.eventId);

    // 載入所有班表配置並建立查詢表
    const configsResult = ShiftConfigService.getAll();
    const configMap = {};
    if (configsResult.success) {
      configsResult.data.forEach(config => {
        configMap[config.shiftConfigId] = config;
      });
    }

    // 載入所有排班並建立按事件分組的查詢表
    const assignmentsResult = AssignmentService.getAll();
    const assignmentsByEvent = {};
    const allAssignments = [];
    if (assignmentsResult.success) {
      assignmentsResult.data.forEach(a => {
        // 只收集本月事件的排班
        if (eventIds.includes(a.eventId)) {
          if (!assignmentsByEvent[a.eventId]) {
            assignmentsByEvent[a.eventId] = [];
          }
          assignmentsByEvent[a.eventId].push(a);
          allAssignments.push(a);
        }
      });
    }

    // 載入所有使用者並建立查詢表
    const usersResult = UserService.getAll();
    const userMap = {};
    if (usersResult.success) {
      usersResult.data.forEach(user => {
        userMap[user.userId] = user;
      });
    }

    return {
      success: true,
      year: year,
      month: month,
      events: events,
      eventIds: eventIds,
      configMap: configMap,
      assignmentsByEvent: assignmentsByEvent,
      allAssignments: allAssignments,
      userMap: userMap,
      users: usersResult.success ? usersResult.data : []
    };
  },

  /**
   * 取得總覽資料（使用快取）
   */
  _getOverview: function(cache) {
    const events = cache.events;
    let totalAssignments = 0;
    let totalRequired = 0;
    let fullyStaffed = 0;

    events.forEach(event => {
      const config = cache.configMap[event.shiftConfigId];
      const minReq = config ? config.minReq : 1;
      totalRequired += minReq;

      const assignments = cache.assignmentsByEvent[event.eventId] || [];
      totalAssignments += assignments.length;
      if (assignments.length >= minReq) {
        fullyStaffed++;
      }
    });

    return {
      totalEvents: events.length,
      totalAssignments: totalAssignments,
      totalRequired: totalRequired,
      fullyStaffed: fullyStaffed,
      completionRate: events.length > 0
        ? Math.round((fullyStaffed / events.length) * 100)
        : 0
    };
  },

  /**
   * 取得各類別進度（使用快取）
   */
  _getCategoryProgress: function(cache) {
    const categories = {
      '廚務': { icon: '🍳', total: 0, completed: 0, assigned: 0, required: 0 },
      '輪值': { icon: '🏠', total: 0, completed: 0, assigned: 0, required: 0 },
      '服務': { icon: '🤝', total: 0, completed: 0, assigned: 0, required: 0 },
      '禮節': { icon: '🙏', total: 0, completed: 0, assigned: 0, required: 0 },
      '其他': { icon: '📋', total: 0, completed: 0, assigned: 0, required: 0 }
    };

    cache.events.forEach(event => {
      const config = cache.configMap[event.shiftConfigId];
      const minReq = config ? config.minReq : 1;

      // 判斷類別
      let category = '其他';
      if (event.priority === CONFIG.PRIORITY.KITCHEN) category = '廚務';
      else if (event.priority === CONFIG.PRIORITY.DUTY) category = '輪值';
      else if (event.priority === CONFIG.PRIORITY.SERVICE) category = '服務';
      else if (event.priority === CONFIG.PRIORITY.RITUAL) category = '禮節';

      categories[category].total++;
      categories[category].required += minReq;

      const assignments = cache.assignmentsByEvent[event.eventId] || [];
      const count = assignments.length;
      categories[category].assigned += count;
      if (count >= minReq) {
        categories[category].completed++;
      }
    });

    // 計算完成率
    Object.keys(categories).forEach(key => {
      const cat = categories[key];
      cat.completionRate = cat.total > 0
        ? Math.round((cat.completed / cat.total) * 100)
        : 0;
      cat.staffingRate = cat.required > 0
        ? Math.round((cat.assigned / cat.required) * 100)
        : 0;
    });

    return categories;
  },

  /**
   * 取得人力缺口警示（使用快取）
   */
  _getShortages: function(cache) {
    const shortages = [];

    cache.events.forEach(event => {
      const config = cache.configMap[event.shiftConfigId];
      if (!config) return;

      const minReq = config.minReq || 1;
      const genderReq = config.genderReq || {};

      const assignments = cache.assignmentsByEvent[event.eventId] || [];
      const assignedCount = assignments.length;

      // 人數不足
      if (assignedCount < minReq) {
        shortages.push({
          type: 'count',
          severity: assignedCount === 0 ? 'critical' : 'warning',
          eventId: event.eventId,
          eventName: event.name,
          date: event.date,
          required: minReq,
          assigned: assignedCount,
          shortage: minReq - assignedCount,
          message: `人數不足 ${minReq - assignedCount} 人`
        });
      }

      // 性別缺口
      if (genderReq.M || genderReq.F) {
        let maleCount = 0;
        let femaleCount = 0;

        assignments.forEach(a => {
          const user = cache.userMap[a.userId];
          if (user) {
            if (user.gender === 'M') maleCount++;
            else if (user.gender === 'F') femaleCount++;
          }
        });

        const maleReq = genderReq.M || 0;
        const femaleReq = genderReq.F || 0;

        if (maleCount < maleReq || femaleCount < femaleReq) {
          shortages.push({
            type: 'gender',
            severity: 'warning',
            eventId: event.eventId,
            eventName: event.name,
            date: event.date,
            maleReq: maleReq,
            femaleReq: femaleReq,
            maleCount: maleCount,
            femaleCount: femaleCount,
            message: `乾道缺 ${Math.max(0, maleReq - maleCount)} 人，坤道缺 ${Math.max(0, femaleReq - femaleCount)} 人`
          });
        }
      }
    });

    // 按嚴重程度和日期排序
    shortages.sort((a, b) => {
      if (a.severity !== b.severity) {
        return a.severity === 'critical' ? -1 : 1;
      }
      return new Date(a.date) - new Date(b.date);
    });

    return shortages;
  },

  /**
   * 取得出席確認統計（使用快取）
   */
  _getConfirmationStats: function(cache) {
    let confirmed = 0;
    let pending = 0;
    let total = 0;

    cache.allAssignments.forEach(a => {
      total++;
      if (a.status === '已確認') confirmed++;
      else if (a.status === '待確認') pending++;
    });

    return {
      confirmed: confirmed,
      pending: pending,
      total: total,
      rate: total > 0 ? Math.round((confirmed / total) * 100) : 0
    };
  },

  /**
   * 取得即將到來的活動（使用快取）
   */
  _getUpcomingEvents: function(cache) {
    const today = new Date();

    const upcoming = cache.events
      .filter(event => {
        const eventDate = new Date(event.date);
        return eventDate >= today;
      })
      .sort((a, b) => new Date(a.date) - new Date(b.date))
      .slice(0, 10)
      .map(event => {
        const config = cache.configMap[event.shiftConfigId];
        const minReq = config ? config.minReq : 1;

        const assignments = cache.assignmentsByEvent[event.eventId] || [];
        const assigned = assignments.length;

        const eventDate = new Date(event.date);
        const daysUntil = Math.ceil((eventDate - today) / (1000 * 60 * 60 * 24));

        return {
          eventId: event.eventId,
          name: event.name,
          date: event.date,
          daysUntil: daysUntil,
          required: minReq,
          assigned: assigned,
          status: assigned >= minReq ? 'ready' : (assigned > 0 ? 'partial' : 'empty')
        };
      });

    return upcoming;
  },

  /**
   * 取得換班申請統計
   */
  _getSwapRequestsStats: function() {
    const pendingResult = SwapService.getPending();
    const pending = pendingResult.success ? pendingResult.data.length : 0;

    const allResult = SwapService.getAll();
    let approved = 0;
    let rejected = 0;

    if (allResult.success) {
      allResult.data.forEach(swap => {
        if (swap.status === '已核准') approved++;
        else if (swap.status === '已駁回') rejected++;
      });
    }

    return {
      pending: pending,
      approved: approved,
      rejected: rejected,
      total: pending + approved + rejected
    };
  },

  /**
   * 取得人員工作量統計（優化版：一次載入所有資料）
   */
  getWorkloadStats: function(year, month) {
    const usersResult = UserService.getAll();
    if (!usersResult.success) {
      return { success: false, error: usersResult.error };
    }

    const eventsResult = EventService.getByMonth(year, month);
    if (!eventsResult.success) {
      return { success: false, error: eventsResult.error };
    }

    const eventIds = eventsResult.data.map(e => e.eventId);
    const eventIdSet = new Set(eventIds);

    // 一次載入所有排班並按使用者分組
    const assignmentsResult = AssignmentService.getAll();
    const assignmentsByUser = {};
    if (assignmentsResult.success) {
      assignmentsResult.data.forEach(a => {
        // 只統計本月事件的排班
        if (eventIdSet.has(a.eventId)) {
          if (!assignmentsByUser[a.userId]) {
            assignmentsByUser[a.userId] = 0;
          }
          assignmentsByUser[a.userId]++;
        }
      });
    }

    const workload = usersResult.data
      .filter(u => u.status === '在職')
      .map(user => {
        return {
          userId: user.userId,
          name: user.name,
          region: user.region,
          assignmentCount: assignmentsByUser[user.userId] || 0
        };
      })
      .sort((a, b) => b.assignmentCount - a.assignmentCount);

    // 計算平均值
    const total = workload.reduce((sum, w) => sum + w.assignmentCount, 0);
    const average = workload.length > 0 ? (total / workload.length).toFixed(1) : 0;

    return {
      success: true,
      data: {
        workload: workload,
        average: average,
        max: workload.length > 0 ? workload[0].assignmentCount : 0,
        min: workload.length > 0 ? workload[workload.length - 1].assignmentCount : 0
      }
    };
  },

  /**
   * 取得區域統計（優化版：一次載入所有資料）
   */
  getRegionStats: function(year, month) {
    const usersResult = UserService.getAll();
    if (!usersResult.success) {
      return { success: false, error: usersResult.error };
    }

    const eventsResult = EventService.getByMonth(year, month);
    if (!eventsResult.success) {
      return { success: false, error: eventsResult.error };
    }

    const eventIds = eventsResult.data.map(e => e.eventId);
    const eventIdSet = new Set(eventIds);

    // 一次載入所有排班並按使用者分組
    const assignmentsResult = AssignmentService.getAll();
    const assignmentCountByUser = {};
    if (assignmentsResult.success) {
      assignmentsResult.data.forEach(a => {
        // 只統計本月事件的排班
        if (eventIdSet.has(a.eventId)) {
          if (!assignmentCountByUser[a.userId]) {
            assignmentCountByUser[a.userId] = 0;
          }
          assignmentCountByUser[a.userId]++;
        }
      });
    }

    const regions = {};

    usersResult.data
      .filter(u => u.status === '在職')
      .forEach(user => {
        const region = user.region || '未分組';
        if (!regions[region]) {
          regions[region] = {
            totalUsers: 0,
            totalAssignments: 0,
            users: []
          };
        }

        regions[region].totalUsers++;
        regions[region].totalAssignments += assignmentCountByUser[user.userId] || 0;
      });

    // 計算平均
    Object.keys(regions).forEach(region => {
      const r = regions[region];
      r.averagePerUser = r.totalUsers > 0
        ? (r.totalAssignments / r.totalUsers).toFixed(1)
        : 0;
    });

    return { success: true, data: regions };
  }
};
