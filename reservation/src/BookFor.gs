/**
 * 老師代約：老師在管理頁幫已有學生資料的學生約正式課（只有管理密鑰能呼叫）。
 * - 不受 MIN_NOTICE_HOURS（24 小時）與開放時段限制，只擋已經過去的時間。
 * - 時段和行事曆其他行程（非整天）重疊時丟 CLASH:，前端問過老師再帶 force 重送。
 * - 預約表「來源」＝私下、狀態直接「已確認」，走 confirmPrivate_：建 Zoom、寫課程記錄表（扣堂數）、行事曆邀請學生。
 * - 改時間＝先在「上課與預約」取消舊的那堂，再到這裡約新的。
 */

/**
 * @param name 學生表的姓名
 * @param startStr 台北時間 yyyy-MM-dd HH:mm
 * @param length 25 或 50
 * @param force 時段和行事曆其他行程重疊時仍要約
 * @return {{id:string, zoom:string, note:string}}
 */
function adminBookFor(name, startStr, length, force) {
  name = String(name || '').trim();
  length = Number(length);
  const s = readStudents_().filter(function (x) { return x.name === name; })[0];
  if (!s) throw new Error('找不到學生「' + name + '」，請先在「學生」建立');
  if (CONFIG.ALLOWED_LENGTHS.indexOf(length) < 0) throw new Error('課長不正確');
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(startStr))) throw new Error('時間格式不正確');
  const start = parseLocal_(startStr);
  if (start.getTime() < Date.now()) throw new Error('這個時間已經過了');
  const occupiedEnd = parseLocal_(addMinutesStr_(startStr, occupiedMinutes_(length, CONFIG.SLOT_MINUTES)));

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('系統忙碌中，請稍後再試');
  try {
    if (!force) {
      const clash = getCal_().getEvents(start, occupiedEnd).filter(function (ev) { return !ev.isAllDayEvent(); });
      if (clash.length) throw new Error('CLASH:這個時間行事曆已經有：' + clash.map(function (ev) { return ev.getTitle(); }).join('、'));
    }
    const b = {
      '編號': nextBookingId_(), '來源': '私下', '學生': name, '平台顯示名稱': '',
      '開始': start, '實際結束': parseLocal_(addMinutesStr_(startStr, length)), '佔用結束': occupiedEnd,
      '課長': length, '狀態': STATUS.CONFIRMED, '備註': '老師代約', '建立時間': new Date(),
    };
    confirmPrivate_(b);
    syncCalendarEvent_(b);
    writeBooking_(b);
    bustCaches_();
    return { id: b['編號'], zoom: b['Zoom連結'] || '', note: b['備註'] };
  } finally { lock.releaseLock(); }
}
