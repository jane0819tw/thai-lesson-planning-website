/**
 * 體驗課：老師在管理頁幫還沒上正式課的人約一堂 25 分鐘免費體驗課。
 * - 預約表「來源」＝體驗課、狀態直接「已確認」；不建學生檔、不寫課程記錄表、不扣堂數、不需要 email（不寄邀請）。
 * - 建立 Zoom，會議標題＝老師填的名稱＋「體驗課」（例：小明體驗課）。
 * - 行事曆照一般已確認的課佔位；取消時走 applyStatusChange_（刪 Zoom、刪行事曆）。
 */

const TRIAL_SOURCE = '體驗課';
const TRIAL_MINUTES = 25;

/**
 * @param name 老師填的名稱（Zoom 標題會是 name + '體驗課'）
 * @param startStr 台北時間 yyyy-MM-dd HH:mm
 * @param force 時段和行事曆其他行程重疊時仍要約（前端先問過老師）
 * @return {{id:string, zoom:string, topic:string, note:string}}
 */
function adminBookTrial(name, startStr, force) {
  name = String(name || '').trim().replace(/\s*體驗課$/, ''); // 老師自己多打了「體驗課」也不會變成「體驗課體驗課」
  if (!name) throw new Error('請填體驗課的名稱');
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(startStr))) throw new Error('時間格式不正確');
  const start = parseLocal_(startStr);
  if (start.getTime() < Date.now()) throw new Error('這個時間已經過了');
  const occupiedEnd = parseLocal_(addMinutesStr_(startStr, occupiedMinutes_(TRIAL_MINUTES, CONFIG.SLOT_MINUTES)));

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('系統忙碌中，請稍後再試');
  try {
    if (!force) {
      const clash = getCal_().getEvents(start, occupiedEnd).filter(function (ev) { return !ev.isAllDayEvent(); });
      if (clash.length) throw new Error('CLASH:這個時間行事曆已經有：' + clash.map(function (ev) { return ev.getTitle(); }).join('、'));
    }
    const b = {
      '編號': nextBookingId_(), '來源': TRIAL_SOURCE, '學生': name, '平台顯示名稱': '',
      '開始': start, '實際結束': parseLocal_(addMinutesStr_(startStr, TRIAL_MINUTES)), '佔用結束': occupiedEnd,
      '課長': TRIAL_MINUTES, '狀態': STATUS.CONFIRMED, '備註': '免費體驗課', '建立時間': new Date(),
    };
    const topic = trialTopic_(name);
    if (!zoomConfigured_()) addNote_(b, '尚未設定 Zoom 金鑰，未建立會議');
    else {
      try { const m = zoomCreateMeeting_(topic, startStr, TRIAL_MINUTES, ''); b['Zoom連結'] = m.joinUrl; b['會議編號'] = m.id; }
      catch (e) { addNote_(b, 'Zoom 建立失敗：' + e.message); }
    }
    syncCalendarEvent_(b);
    writeBooking_(b);
    bustCaches_();
    return { id: b['編號'], zoom: b['Zoom連結'] || '', topic: topic, note: b['Zoom連結'] ? '' : b['備註'] };
  } finally { lock.releaseLock(); }
}

function trialTopic_(name) { return String(name).trim() + '體驗課'; }

/** 取消後又改回「已確認」：重新建立 Zoom（已有連結就不動） */
function ensureTrialZoom_(b) {
  if (b['Zoom連結'] || !zoomConfigured_()) return;
  try { const m = zoomCreateMeeting_(trialTopic_(b['學生']), toLocalStr_(b['開始']), Number(b['課長']) || TRIAL_MINUTES, ''); b['Zoom連結'] = m.joinUrl; b['會議編號'] = m.id; }
  catch (e) { addNote_(b, 'Zoom 建立失敗：' + e.message); }
}
