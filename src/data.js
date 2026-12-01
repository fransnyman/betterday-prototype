// Habits offered in the add flow (step 1) and the content shown for them.
export const HABITS = {
  SB: { name: 'Screen Break', icon: 'eye', short: 'Rest your eyes', info: 'Rest your eyes from the screen', desc: 'Look away from your screen', benefits: ['Boosts productivity', 'Improves focus', 'Reduces mental fatigue'] },
  DW: { name: 'Drink Water', icon: 'droplet', short: 'Stay hydrated', info: 'Stay hydrated during the day', desc: 'Drink a full glass of water', benefits: ['Keeps you focused', 'Prevents headaches', 'Supports your energy'] },
  ST: { name: 'Stretch', icon: 'stretch', short: 'Loosen your body', info: 'Loosen your neck and shoulders', desc: 'Stretch neck, back and shoulders', benefits: ['Loosens tight muscles', 'Improves posture', 'Releases tension'] },
  WO: { name: 'Walk Outside', icon: 'sun', short: 'Get some daylight', info: 'Get some daylight and movement', desc: 'Step outside and walk', benefits: ['Daylight lifts your mood', 'Gets your body moving', 'Clears your head'] },
}
export const HABIT_ORDER = ['SB', 'DW', 'ST', 'WO']

export const CUSTOM_IDEAS = [
  { name: 'Breathing exercise', info: 'Two minutes of slow breathing' },
  { name: 'Eye exercises', info: 'Look far away, then near' },
  { name: 'Tidy your desk', info: 'A quick reset of your space' },
]
export const CUSTOM_BENEFITS = ['Builds a healthy routine', 'Gives your mind a reset', 'Small steps add up']

export const DURATIONS = [
  { v: 5, cap: 'Quick reset' },
  { v: 10, cap: 'Recommended', rec: true },
  { v: 15, cap: 'Longer rest' },
  { v: 20, cap: 'Deep rest' },
]
export const REPEATS = ['Every day', 'Weekdays', 'Weekends']
export const TIMES = ['12:00', '13:30', '15:00', '16:30', '17:00']
export const OTHER_TIMES = ['11:00', '19:00', '20:30']
export const REMINDERS = [
  { v: 'start', label: 'At start' },
  { v: '5', label: '5 min before' },
  { v: '15', label: '15 min before' },
]

export const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
export const fromMin = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
const short = (t) => { const [h, m] = t.split(':'); return `${Number(h)}:${m}` }
// Time as shown next to the timeline in the Figma design, e.g. "8:00am", "16:30pm".
export const fmtHome = (t) => `${short(t)}${toMin(t) < 720 ? 'am' : 'pm'}`
export const fmtTime = (t) => short(t)
export const reminderLabel = (on, r) => (!on ? 'Off' : REMINDERS.find((x) => x.v === r).label)

const mk = (key, time, dur, extra = {}) => {
  const h = HABITS[key]
  const base = time
  const step = key === 'DW' ? 60 : 30
  return {
    id: key.toLowerCase(),
    habit: key,
    name: h.name,
    icon: h.icon,
    info: h.info,
    desc: h.desc,
    benefits: h.benefits,
    time,
    baseTime: base,
    options: [fromMin(toMin(base) - step), base, fromMin(toMin(base) + step)],
    dur,
    repeat: 'Every day',
    reminderOn: true,
    reminder: '5',
    status: 'planned',
    isNew: false,
    ...extra,
  }
}

export const seedActivities = () => [
  mk('DW', '08:00', 5, { status: 'done', doneAt: '8:04', seededDone: true }),
  mk('SB', '10:00', 10),
  mk('WO', '16:00', 20),
  mk('ST', '18:00', 5),
]

export const newActivityFromDraft = (d) => {
  const h = d.habit === 'custom' ? null : HABITS[d.habit]
  const name = h ? h.name : d.customName
  return {
    id: 'new-' + Date.now(),
    habit: d.habit,
    name,
    icon: h ? h.icon : 'sparkles',
    info: h ? h.info : d.customInfo,
    desc: h ? h.desc : d.customInfo,
    benefits: h ? h.benefits : CUSTOM_BENEFITS,
    time: d.time,
    baseTime: d.time,
    options: [fromMin(toMin(d.time) - 30), d.time, fromMin(toMin(d.time) + 30)],
    dur: d.dur,
    repeat: d.repeat,
    reminderOn: d.reminderOn,
    reminder: d.reminder,
    status: 'planned',
    isNew: true,
  }
}

export const sortByTime = (list) => [...list].sort((a, b) => toMin(a.time) - toMin(b.time))
