/**
 * Time and timezone utilities.
 * 
 * All timestamps are stored in UTC in the database.
 * IST (Indian Standard Time) conversion is done only at the display layer.
 * 
 * IST = UTC + 5:30
 */

/**
 * IST timezone offset in milliseconds.
 * 5 hours 30 minutes = 19800 seconds = 19800000 milliseconds
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Convert UTC Date to IST Date (for display purposes).
 * The Date object still represents the same instant in time.
 * 
 * @param utcDate - Date in UTC
 * @returns Date adjusted for IST display
 */
export const toIST = (utcDate: Date): Date => {
  return new Date(utcDate.getTime() + IST_OFFSET_MS);
};

/**
 * Convert IST Date to UTC Date (for database storage).
 * 
 * @param istDate - Date in IST
 * @returns Date adjusted back to UTC
 */
export const toUTC = (istDate: Date): Date => {
  return new Date(istDate.getTime() - IST_OFFSET_MS);
};

/**
 * Get current time in IST.
 * 
 * @returns Current Date object adjusted for IST
 */
export const nowIST = (): Date => {
  return toIST(new Date());
};

/**
 * Format Date as IST time string in 24-hour format.
 * 
 * @param date - Date to format
 * @returns Time string in HH:MM format (IST)
 * 
 * @example
 * formatTimeIST(new Date()) // '09:45'
 */
export const formatTimeIST = (date: Date): string => {
  const istDate = toIST(date);
  const hours = istDate.getUTCHours().toString().padStart(2, '0');
  const minutes = istDate.getUTCMinutes().toString().padStart(2, '0');
  return `${hours}:${minutes}`;
};

/**
 * Parse IST time string to today's Date in UTC.
 * 
 * @param timeString - Time in HH:MM format (IST)
 * @returns Date object in UTC for today at the specified IST time
 * 
 * @example
 * parseTimeIST('09:30') // Today at 9:30 AM IST (stored as UTC)
 */
export const parseTimeIST = (timeString: string): Date => {
  const [hoursStr, minutesStr] = timeString.split(':');
  const hours = parseInt(hoursStr ?? '0', 10);
  const minutes = parseInt(minutesStr ?? '0', 10);

  if (isNaN(hours) || isNaN(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    throw new Error(`Invalid time string: ${timeString}. Expected HH:MM format.`);
  }

  // Create date at specified IST time today
  const now = nowIST();
  const istDate = new Date(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    hours,
    minutes,
    0,
    0
  );

  // Convert back to UTC for storage
  return toUTC(istDate);
};

/**
 * Check if a time is within a time range (IST).
 * 
 * @param time - Time to check
 * @param startTime - Start of range in HH:MM format (IST)
 * @param endTime - End of range in HH:MM format (IST)
 * @returns true if time is within range, false otherwise
 * 
 * @example
 * isTimeInRange(new Date(), '09:30', '11:00') // true if current time is between 9:30 and 11:00 IST
 */
export const isTimeInRange = (time: Date, startTime: string, endTime: string): boolean => {
  const timeIST = toIST(time);
  const start = parseTimeIST(startTime);
  const end = parseTimeIST(endTime);

  const timeMinutes = timeIST.getUTCHours() * 60 + timeIST.getUTCMinutes();
  const startMinutes = toIST(start).getUTCHours() * 60 + toIST(start).getUTCMinutes();
  const endMinutes = toIST(end).getUTCHours() * 60 + toIST(end).getUTCMinutes();

  return timeMinutes >= startMinutes && timeMinutes <= endMinutes;
};

/**
 * Get day of week in IST.
 * 
 * @param date - Date to check
 * @returns Day of week: 0 (Sunday) to 6 (Saturday)
 */
export const getDayOfWeekIST = (date: Date): number => {
  return toIST(date).getUTCDay();
};

/**
 * Check if date is a weekend in IST.
 * 
 * @param date - Date to check
 * @returns true if Saturday or Sunday in IST
 */
export const isWeekendIST = (date: Date): boolean => {
  const day = getDayOfWeekIST(date);
  return day === 0 || day === 6; // Sunday or Saturday
};

/**
 * Check if date is a Monday in IST.
 * Used for 'monday_open' skip condition.
 * 
 * @param date - Date to check
 * @returns true if Monday in IST
 */
export const isMondayIST = (date: Date): boolean => {
  return getDayOfWeekIST(date) === 1;
};

/**
 * Get start of day in IST as UTC Date.
 * 
 * @param date - Date to get start of day for
 * @returns Date at 00:00:00 IST (stored as UTC)
 */
export const getStartOfDayIST = (date: Date): Date => {
  const istDate = toIST(date);
  const startOfDay = new Date(
    istDate.getUTCFullYear(),
    istDate.getUTCMonth(),
    istDate.getUTCDate(),
    0,
    0,
    0,
    0
  );
  return toUTC(startOfDay);
};

/**
 * Get end of day in IST as UTC Date.
 * 
 * @param date - Date to get end of day for
 * @returns Date at 23:59:59.999 IST (stored as UTC)
 */
export const getEndOfDayIST = (date: Date): Date => {
  const istDate = toIST(date);
  const endOfDay = new Date(
    istDate.getUTCFullYear(),
    istDate.getUTCMonth(),
    istDate.getUTCDate(),
    23,
    59,
    59,
    999
  );
  return toUTC(endOfDay);
};

/**
 * Format date for display in IST.
 * 
 * @param date - Date to format
 * @returns Date string in YYYY-MM-DD format (IST)
 */
export const formatDateIST = (date: Date): string => {
  const istDate = toIST(date);
  const year = istDate.getUTCFullYear();
  const month = (istDate.getUTCMonth() + 1).toString().padStart(2, '0');
  const day = istDate.getUTCDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Format date and time for display in IST.
 * 
 * @param date - Date to format
 * @returns DateTime string in YYYY-MM-DD HH:MM:SS format (IST)
 */
export const formatDateTimeIST = (date: Date): string => {
  const istDate = toIST(date);
  const dateStr = formatDateIST(date);
  const hours = istDate.getUTCHours().toString().padStart(2, '0');
  const minutes = istDate.getUTCMinutes().toString().padStart(2, '0');
  const seconds = istDate.getUTCSeconds().toString().padStart(2, '0');
  return `${dateStr} ${hours}:${minutes}:${seconds}`;
};
