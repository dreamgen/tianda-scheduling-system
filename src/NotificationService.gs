/**
 * 天達堂排班管理系統 - 通知服務
 *
 * 實作 LINE Notify 整合：
 * - 班表發布通知
 * - 換班確認通知
 * - 出勤提醒
 * - 前 N 日提醒
 */

const NotificationService = {
  // LINE Notify Token（需在 Google Apps Script 專案設定中設定）
  LINE_NOTIFY_URL: 'https://notify-api.line.me/api/notify',

  /**
   * 取得 LINE Notify Token
   */
  _getLineToken: function() {
    const properties = PropertiesService.getScriptProperties();
    return properties.getProperty('LINE_NOTIFY_TOKEN');
  },

  /**
   * 設定 LINE Notify Token
   */
  setLineToken: function(token) {
    const properties = PropertiesService.getScriptProperties();
    properties.setProperty('LINE_NOTIFY_TOKEN', token);
    return { success: true };
  },

  /**
   * 發送 LINE 通知
   */
  sendLineNotify: function(message) {
    const token = this._getLineToken();
    if (!token) {
      return { success: false, error: 'LINE Notify Token 未設定' };
    }

    try {
      const options = {
        method: 'post',
        headers: {
          'Authorization': 'Bearer ' + token,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        payload: {
          message: message
        }
      };

      const response = UrlFetchApp.fetch(this.LINE_NOTIFY_URL, options);
      const result = JSON.parse(response.getContentText());

      if (result.status === 200) {
        return { success: true };
      } else {
        return { success: false, error: result.message };
      }
    } catch (e) {
      return { success: false, error: e.message };
    }
  },

  /**
   * 發送班表發布通知
   */
  sendSchedulePublished: function(year, month) {
    const eventsResult = EventService.getByMonth(year, month);
    if (!eventsResult.success) {
      return { success: false, error: eventsResult.error };
    }

    const events = eventsResult.data;
    let totalAssignments = 0;

    events.forEach(event => {
      const assignmentsResult = AssignmentService.getByEvent(event.eventId);
      if (assignmentsResult.success) {
        totalAssignments += assignmentsResult.data.length;
      }
    });

    const message = `
📅 天達堂 ${year}年${month}月 班表已發布

📊 本月排班統計：
• 活動數：${events.length} 場
• 排班人次：${totalAssignments} 人次

請至系統確認您的班表並回覆出席狀態。

🔗 系統連結：[排班系統網址]
    `.trim();

    return this.sendLineNotify(message);
  },

  /**
   * 發送個人班表通知
   */
  sendPersonalSchedule: function(userId, year, month) {
    const userResult = UserService.getById(userId);
    if (!userResult.success) {
      return { success: false, error: userResult.error };
    }

    const user = userResult.data;
    const assignmentsResult = AssignmentService.getByUser(userId);
    if (!assignmentsResult.success) {
      return { success: false, error: assignmentsResult.error };
    }

    const eventsResult = EventService.getByMonth(year, month);
    if (!eventsResult.success) {
      return { success: false, error: eventsResult.error };
    }

    const eventIds = eventsResult.data.map(e => e.eventId);
    const monthAssignments = assignmentsResult.data.filter(a =>
      eventIds.includes(a.eventId)
    );

    if (monthAssignments.length === 0) {
      return { success: true, message: '本月無排班' };
    }

    let scheduleText = '';
    for (const assignment of monthAssignments) {
      const event = eventsResult.data.find(e => e.eventId === assignment.eventId);
      if (event) {
        scheduleText += `• ${event.date} ${event.name} - ${assignment.role}\n`;
      }
    }

    const message = `
📅 ${user.name} 您好！

以下是您 ${year}年${month}月 的服務班表：

${scheduleText}
共 ${monthAssignments.length} 場服務

請確認後回覆出席狀態，如需換班請至系統申請。

感恩您的發心！
    `.trim();

    // 如果有 LINE ID，可以發送個人通知
    // 這裡先發送到群組
    return this.sendLineNotify(message);
  },

  /**
   * 發送出勤提醒（前 N 日）
   */
  sendReminder: function(daysBeforeEvent) {
    const today = new Date();
    const targetDate = new Date(today);
    targetDate.setDate(targetDate.getDate() + daysBeforeEvent);

    const dateStr = Utilities.formatDate(targetDate, Session.getScriptTimeZone(), 'yyyy-MM-dd');

    const eventsResult = EventService.getByDate(dateStr);
    if (!eventsResult.success || eventsResult.data.length === 0) {
      return { success: true, message: '無活動需提醒' };
    }

    const results = [];

    eventsResult.data.forEach(event => {
      const assignmentsResult = AssignmentService.getByEvent(event.eventId);
      if (!assignmentsResult.success) return;

      const assignments = assignmentsResult.data;
      const pendingCount = assignments.filter(a => a.status === '待確認').length;

      let staffList = '';
      assignments.forEach(a => {
        const userResult = UserService.getById(a.userId);
        if (userResult.success) {
          const statusIcon = a.status === '已確認' ? '✅' : '⏳';
          staffList += `${statusIcon} ${userResult.data.name} - ${a.role}\n`;
        }
      });

      const message = `
⏰ 活動提醒 - ${daysBeforeEvent === 1 ? '明天' : `${daysBeforeEvent}天後`}

📅 ${event.date}
📌 ${event.name}

👥 服務人員：
${staffList}
${pendingCount > 0 ? `\n⚠️ 尚有 ${pendingCount} 人未確認出席` : '✅ 全員已確認'}
      `.trim();

      const result = this.sendLineNotify(message);
      results.push({
        eventId: event.eventId,
        eventName: event.name,
        notificationResult: result
      });
    });

    return { success: true, data: results };
  },

  /**
   * 發送換班申請通知
   */
  sendSwapRequest: function(swapId) {
    const swapResult = SwapService.getById(swapId);
    if (!swapResult.success) {
      return { success: false, error: swapResult.error };
    }

    const swap = swapResult.data;

    const assignmentResult = AssignmentService.getById(swap.assignmentId);
    if (!assignmentResult.success) {
      return { success: false, error: assignmentResult.error };
    }

    const assignment = assignmentResult.data;

    const eventResult = EventService.getById(assignment.eventId);
    if (!eventResult.success) {
      return { success: false, error: eventResult.error };
    }

    const event = eventResult.data;

    const applicantResult = UserService.getById(swap.applicantId);
    const applicant = applicantResult.success ? applicantResult.data.name : '未知';

    const message = `
🔄 換班申請通知

📅 ${event.date} ${event.name}
👤 申請人：${applicant}
📋 職務：${assignment.role}
📝 原因：${swap.reason || '未說明'}

${swap.targetUserId ? '已找到替換人，待審核中' : '尚未找到替換人，歡迎認領！'}

請組長至系統審核。
    `.trim();

    return this.sendLineNotify(message);
  },

  /**
   * 發送換班結果通知
   */
  sendSwapResult: function(swapId) {
    const swapResult = SwapService.getById(swapId);
    if (!swapResult.success) {
      return { success: false, error: swapResult.error };
    }

    const swap = swapResult.data;

    const assignmentResult = AssignmentService.getById(swap.assignmentId);
    const assignment = assignmentResult.success ? assignmentResult.data : null;

    const applicantResult = UserService.getById(swap.applicantId);
    const applicant = applicantResult.success ? applicantResult.data.name : '未知';

    let targetName = '';
    if (swap.targetUserId) {
      const targetResult = UserService.getById(swap.targetUserId);
      targetName = targetResult.success ? targetResult.data.name : '未知';
    }

    const statusIcon = swap.status === '已核准' ? '✅' : '❌';
    const statusText = swap.status === '已核准' ? '已核准' : '已駁回';

    const message = `
${statusIcon} 換班申請${statusText}

👤 申請人：${applicant}
${targetName ? `👥 替換人：${targetName}` : ''}
📋 審核結果：${swap.status}
${swap.approvalNotes ? `📝 備註：${swap.approvalNotes}` : ''}
    `.trim();

    return this.sendLineNotify(message);
  },

  /**
   * 設定定時提醒觸發器
   */
  setupReminderTriggers: function() {
    // 清除舊的觸發器
    const triggers = ScriptApp.getProjectTriggers();
    triggers.forEach(trigger => {
      if (trigger.getHandlerFunction() === 'dailyReminderCheck') {
        ScriptApp.deleteTrigger(trigger);
      }
    });

    // 設定每日早上 8 點執行
    ScriptApp.newTrigger('dailyReminderCheck')
      .timeBased()
      .atHour(8)
      .everyDays(1)
      .create();

    return { success: true, message: '提醒觸發器已設定' };
  }
};

/**
 * 每日提醒檢查（由觸發器呼叫）
 */
function dailyReminderCheck() {
  // 發送 3 天前提醒
  NotificationService.sendReminder(3);

  // 發送 1 天前提醒
  NotificationService.sendReminder(1);
}
