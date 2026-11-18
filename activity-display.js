// Each X estimates 65% of one half-hour of open-table time.
// This is a display calculation; the saved X/blank cells stay unchanged.
export const OPEN_TIME_FACTOR = 0.65;
export const MINUTES_PER_X = 30 * OPEN_TIME_FACTOR;
export const estimatedHours = (marks,factor=OPEN_TIME_FACTOR) => marks * (30 * factor) / 60;
export const formatHours = (marks,factor=OPEN_TIME_FACTOR) => estimatedHours(marks,factor).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
export const openTimeNote = (factor=OPEN_TIME_FACTOR) => `Estimated open time: each X = ${Number((factor*100).toFixed(6))}% of 30 minutes = ${Number((30*factor).toFixed(6))} minutes. Table-hours add time across tables; they are not elapsed clock hours.`;
export const OPEN_TIME_NOTE = openTimeNote();

const TABLES = Object.freeze({
  '3': ['Ultimate Texas Holdem', 'UTH'],
  '5': ['BlackJack 1', 'BJ-1'],
  '6': ['Three Card Poker', 'TCP'],
  '7': ['Baccarat 2', 'BAC-2'],
  '8': ['BlackJack 2', 'BJ-2'],
  '9': ['Baccarat 1', 'BAC-1']
});
export function tableName(id,{short=false}={}) {
  const table=Object.prototype.hasOwnProperty.call(TABLES,String(id))?TABLES[String(id)]:null;
  return table?(short?table[1]:`${table[0]} (${table[1]})`):`Table ${id}`;
}

// Select values are hour starts in minutes. Include every observation in the
// final hour, including :30; the records module handles midnight wrapping.
export function hourWindow(from='',to='') {
  return {from:from===''?null:Number(from),to:to===''?null:Number(to)+59};
}
