const format = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" });

/** Calendar date in Bangladesh, as YYYY-MM-DD. */
export const dhakaDay = (date = new Date()) => format.format(date);

/** Device clocks can be wrong; never accept a time in the future. */
export const clampTime = (value) => {
  const time = new Date(value);
  return Number.isNaN(+time) || time > new Date() ? new Date() : time;
};
