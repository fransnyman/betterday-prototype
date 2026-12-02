import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon, LogoMark, Clock } from './icons.jsx'
import {
  HABITS, HABIT_ORDER, CUSTOM_IDEAS, DURATIONS, REPEATS, TIMES, REMINDERS,
  fmtHome, fmtTime, reminderLabel, seedActivities, newActivityFromDraft, sortByTime, toMin, fromMin,
} from './data.js'

const STORAGE_KEY = 'betterday-prototype-v1'
const LAST_KEY = 'betterday-prototype-last'
const WELCOME_KEY = 'betterday-prototype-welcome-seen'
// This link is only used for testing, so every new visit starts fresh: welcome pages + demo data.
// State lives in sessionStorage: it survives an accidental reload, but not a new tab or a new
// opening of the link. Data saved by older versions (localStorage) is cleared so it can't leak in.
try { [STORAGE_KEY, LAST_KEY, WELCOME_KEY].forEach((k) => localStorage.removeItem(k)) } catch { /* ignore */ }
const emptyDraft = () => ({ habit: null, customName: '', customInfo: '', dur: null, repeat: 'Every day', time: null, reminderOn: true, reminder: '5' })
// Settings offered by the "Use again" card until the participant saves an activity of their own.
const DEFAULT_LAST = { habit: 'SB', customName: '', customInfo: '', dur: 10, repeat: 'Every day', time: '15:00', reminderOn: true, reminder: '5' }

function loadLast() {
  try {
    const raw = sessionStorage.getItem(LAST_KEY)
    if (raw) { const parsed = JSON.parse(raw); if (parsed && parsed.habit && parsed.dur && parsed.time) return parsed }
  } catch { /* ignore */ }
  return DEFAULT_LAST
}

function loadActivities() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (raw) { const parsed = JSON.parse(raw); if (Array.isArray(parsed) && parsed.length) return parsed }
  } catch { /* storage unavailable: start from the sample data */ }
  return seedActivities()
}

export default function App() {
  const [acts, setActs] = useState(loadActivities)
  const [last, setLast] = useState(loadLast)
  // The welcome pages show the first time the app is opened (and again after "Reset demo data").
  const [screen, setScreen] = useState(() => { try { return sessionStorage.getItem(WELCOME_KEY) ? 'home' : 'welcome' } catch { return 'welcome' } })
  const [welcomePage, setWelcomePage] = useState(0)
  const [timePick, setTimePick] = useState(null) // { target: 'add' | 'edit', value: 'HH:MM' }
  const [editMode, setEditMode] = useState(false)
  const [toast, setToast] = useState(null)
  const [dialog, setDialog] = useState(null) // 'discard' | 'end'
  const [sheet, setSheet] = useState(null) // 'ideas' | 'other'
  const [draft, setDraft] = useState(emptyDraft)
  const [fromReview, setFromReview] = useState(false)
  const draftBackup = useRef(null)
  const [saving, setSaving] = useState(false)
  const [editId, setEditId] = useState(null)
  const [editDraft, setEditDraft] = useState(null)
  const [activeId, setActiveId] = useState(null)
  const [timer, setTimer] = useState({ total: 600, left: 600, running: true })
  const [result, setResult] = useState(null) // 'full' | 'early'

  useEffect(() => { try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(acts)) } catch { /* ignore */ } }, [acts])
  useEffect(() => { try { sessionStorage.setItem(LAST_KEY, JSON.stringify(last)) } catch { /* ignore */ } }, [last])

  // Match the phone's browser bar to the screen: blue on Home, light grey elsewhere.
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]')
    const blue = screen === 'home' || (screen === 'welcome' && welcomePage === 0)
    if (meta) meta.setAttribute('content', blue ? '#0088FF' : screen === 'welcome' ? '#FAFAFA' : '#F2F3F7')
  }, [screen, welcomePage])

  // Toasts disappear after 4 seconds.
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  const sorted = useMemo(() => sortByTime(acts), [acts])
  const byId = (id) => acts.find((a) => a.id === id)
  const showToast = (title, rest, undoSnapshot) => setToast({ title, rest, undo: undoSnapshot || null, key: Date.now() })
  const undo = () => { if (toast?.undo) { setActs(toast.undo); showToast('Undone', 'your last change was reverted') } }

  const goHome = () => { setDialog(null); setSheet(null); setTimePick(null); setScreen('home') }
  const finishWelcome = () => { try { sessionStorage.setItem(WELCOME_KEY, '1') } catch { /* ignore */ } setWelcomePage(0); setScreen('home') }

  // The activity (if any) whose slot overlaps [time, time + dur). Used to warn, never to block.
  const overlapWith = (time, dur, excludeId) => {
    if (!time || !dur) return null
    const s = toMin(time), e = s + dur
    return sorted.find((a) => a.id !== excludeId && toMin(a.time) < e && s < toMin(a.time) + a.dur) || null
  }
  const endOf = (a) => fmtTime(fromMin((toMin(a.time) + a.dur) % (24 * 60)))
  const clashNote = (clash) => clash && (
    <div className="plan-check warn"><Icon name="alert" size={18} />Overlaps with {clash.name} ({fmtTime(clash.time)}–{endOf(clash)}) · you can still save</div>
  )

  // ---------- add flow ----------
  const startAdd = () => { setDraft(emptyDraft()); setFromReview(false); setEditMode(false); setToast(null); setScreen('add1') }
  const hasChoices = draft.habit || draft.dur || draft.time
  const cancelAdd = () => { if (hasChoices) setDialog('discard'); else goHome() }
  const editFromReview = (step) => { draftBackup.current = { ...draft }; setFromReview(true); setScreen(step) }
  const cancelReviewEdit = () => { setDraft(draftBackup.current); setFromReview(false); setScreen('review') }
  const confirmReviewEdit = () => { setFromReview(false); setScreen('review') }
  const draftName = draft.habit === 'custom' ? draft.customName : draft.habit ? HABITS[draft.habit].name : ''
  const draftIcon = draft.habit === 'custom' ? 'sparkles' : draft.habit ? HABITS[draft.habit].icon : 'sparkles'
  const draftInfo = draft.habit === 'custom' ? draft.customInfo : draft.habit ? HABITS[draft.habit].info : ''
  const takenTimes = new Set(acts.map((a) => a.time))

  // "Use again": fill in the last saved settings and go straight to Review.
  // If that time is already taken today, keep the habit and length and ask for a new time.
  const lastTaken = takenTimes.has(last.time)
  const useAgain = () => {
    const d = { ...emptyDraft(), ...last }
    if (lastTaken) { setDraft({ ...d, time: null }); setScreen('add3') } else { setDraft(d); setScreen('review') }
  }

  const saveNew = () => {
    setSaving(true)
    setTimeout(() => {
      const snapshot = acts
      const a = newActivityFromDraft(draft)
      const { habit, customName, customInfo, dur, repeat, time, reminderOn, reminder } = draft
      setLast({ habit, customName, customInfo, dur, repeat, time, reminderOn, reminder })
      setActs([...acts.map((x) => ({ ...x, isNew: false })), a])
      setSaving(false)
      setScreen('home')
      showToast('Added', `${a.name} at ${fmtTime(a.time)}`, snapshot)
    }, 900)
  }

  // ---------- edit existing ----------
  const openEdit = (id) => {
    const a = byId(id)
    setEditId(id)
    setEditDraft({ dur: a.dur, repeat: a.repeat, time: a.time, reminderOn: a.reminderOn, reminder: a.reminder })
    setToast(null)
    setScreen('edit')
  }
  const editAct = editId ? byId(editId) : null
  const dirty = !!(editAct && editDraft && ['dur', 'repeat', 'time', 'reminderOn', 'reminder'].some((k) => editAct[k] !== editDraft[k]))
  const saveEdit = () => {
    const snapshot = acts
    setActs(acts.map((a) => (a.id === editId ? { ...a, ...editDraft } : a)))
    setScreen('home')
    showToast('Saved', `${editAct.name} at ${fmtTime(editDraft.time)}`, snapshot)
  }

  // ---------- activity + timer ----------
  const openActivity = (id) => { setActiveId(id); setToast(null); setScreen('activity') }
  const active = activeId ? byId(activeId) : null
  const startTimer = () => { const total = active.dur * 60; setTimer({ total, left: total, running: true }); setScreen('timer') }
  useEffect(() => {
    if (screen !== 'timer' || !timer.running) return
    const t = setInterval(() => setTimer((s) => ({ ...s, left: Math.max(0, s.left - 1) })), 1000)
    return () => clearInterval(t)
  }, [screen, timer.running])
  const finish = (kind) => {
    setDialog(null)
    setResult(kind)
    const elapsed = timer.total - timer.left
    setActs(acts.map((a) => {
      if (a.id !== activeId) return a
      if (kind === 'full') return { ...a, status: 'done' }
      return a.status === 'done' ? a : { ...a, status: 'early', elapsed }
    }))
    setScreen('done')
  }
  useEffect(() => { if (screen === 'timer' && timer.left === 0) finish('full') }, [timer.left, screen]) // eslint-disable-line react-hooks/exhaustive-deps

  const resetDemo = () => {
    try { sessionStorage.removeItem(STORAGE_KEY); sessionStorage.removeItem(LAST_KEY); sessionStorage.removeItem(WELCOME_KEY) } catch { /* ignore */ }
    setActs(seedActivities()); setLast(DEFAULT_LAST); setEditMode(false); setDraft(emptyDraft()); setToast(null)
    setWelcomePage(0); setScreen('welcome') // the next participant starts from the welcome pages
  }

  return (
    <div className="app">
      <StatusBar light={screen === 'home' || (screen === 'welcome' && welcomePage === 0)} />
      <div className="device-home" />
      {screen === 'welcome' && <Welcome page={welcomePage} setPage={setWelcomePage} onDone={finishWelcome} />}
      {screen === 'home' && (
        <Home acts={sorted} editMode={editMode} onToggleEdit={() => { setEditMode(!editMode); setToast(null) }}
          onCard={(id) => (editMode ? openEdit(id) : openActivity(id))} onAdd={startAdd} onReset={resetDemo} />
      )}

      {screen === 'add1' && (
        <StepScreen step={1} label="Habit" onBack={fromReview ? cancelReviewEdit : cancelAdd} showCancel={false}
          bottom={<StepBottom ok={!!draft.habit} hint="Select a habit to continue" okText={`${draftName} selected`} fromReview={fromReview}
            onNext={() => setScreen('add2')} onCancelEdit={cancelReviewEdit} onConfirmEdit={confirmReviewEdit} />}>
          <h1 className="headline">Choose a habit</h1>
          <p className="subtitle">Pick one. You can change it before saving.</p>
          {!fromReview && (
            <div className="use-again">
              <div className="k">Use again · your last settings</div>
              <div className="row">
                <div className="ic"><Icon name={last.habit === 'custom' ? 'sparkles' : HABITS[last.habit].icon} size={24} /></div>
                <div className="grow">
                  <div className="t">{last.habit === 'custom' ? last.customName : HABITS[last.habit].name}</div>
                  <div className="s">{last.dur} min · {last.repeat} · {lastTaken ? 'pick a new time' : fmtTime(last.time)}</div>
                </div>
                <button className="use" onClick={useAgain}>Use</button>
              </div>
            </div>
          )}
          <div className="label" style={{ marginTop: fromReview ? 22 : 20 }}>All habits</div>
          <div className="grid2" style={{ marginTop: 0 }}>
            {HABIT_ORDER.map((k) => (
              <button key={k} className={'opt' + (draft.habit === k ? ' sel' : '')} onClick={() => setDraft({ ...draft, habit: k })}>
                <div className="habit-tile"><Icon name={HABITS[k].icon} size={22} /></div>
                <span className="radio">{draft.habit === k && <Icon name="check" size={14} stroke={3} />}</span>
                <div className="opt-title">{HABITS[k].name}</div>
                <div className="opt-sub">{HABITS[k].short}</div>
              </button>
            ))}
            <button className={'custom-card' + (draft.habit === 'custom' ? ' sel' : '')} style={draft.habit === 'custom' ? { borderStyle: 'solid', background: 'var(--selected)' } : null} onClick={() => setSheet('ideas')}>
              <div className="habit-tile"><Icon name="sparkles" size={22} /></div>
              <div className="grow">
                <div className="t">{draft.habit === 'custom' ? draft.customName : 'Create your own'}</div>
                <div className="s">{draft.habit === 'custom' ? 'Your own habit · tap to change' : 'Pick from ideas'}</div>
              </div>
              <Icon name="chevronRight" size={18} className="chev" />
            </button>
          </div>
        </StepScreen>
      )}

      {screen === 'add2' && (
        <StepScreen step={2} label="Target" onBack={fromReview ? cancelReviewEdit : () => setScreen('add1')} onCancel={fromReview ? cancelReviewEdit : cancelAdd}
          bottom={<StepBottom ok={!!draft.dur} hint="Choose a duration to continue" okText={`${draft.dur} min · ${draft.repeat}`} fromReview={fromReview}
            onNext={() => setScreen('add3')} onCancelEdit={cancelReviewEdit} onConfirmEdit={confirmReviewEdit} />}>
          <h1 className="headline">How long is each break?</h1>
          <p className="subtitle">Short breaks are easier to keep up.</p>
          {!fromReview && <div className="chip">{draftName}<span className="sep" /><button className="change" onClick={() => setScreen('add1')}>Change</button></div>}
          <div className="grid2">
            {DURATIONS.map((d) => (
              <button key={d.v} className={'opt dur' + (draft.dur === d.v ? ' sel' : '')} onClick={() => setDraft({ ...draft, dur: d.v })}>
                <span className="radio">{draft.dur === d.v && <Icon name="check" size={14} stroke={3} />}</span>
                <div><span className="v">{d.v}</span><span className="u">min</span></div>
                {d.rec ? <span className="badge-rec">Recommended</span> : <div className="cap">{d.cap}</div>}
              </button>
            ))}
          </div>
          <div className="label">How often</div>
          <Segmented options={REPEATS.map((r) => ({ v: r, label: r }))} value={draft.repeat} onChange={(v) => setDraft({ ...draft, repeat: v })} />
          <div className="hint-small">Every day is selected by default.</div>
        </StepScreen>
      )}

      {screen === 'add3' && (
        <StepScreen step={3} label="Time" onBack={fromReview ? cancelReviewEdit : () => setScreen('add2')} onCancel={fromReview ? cancelReviewEdit : cancelAdd}
          bottom={<StepBottom ok={!!draft.time} hint="Choose a time to continue" okText={draft.time ? `${fmtTime(draft.time)} · Reminder: ${reminderLabel(draft.reminderOn, draft.reminder)}` : ''}
            nextLabel="Confirm & review" fromReview={fromReview} onNext={() => setScreen('review')} onCancelEdit={cancelReviewEdit} onConfirmEdit={confirmReviewEdit} />}>
          <h1 className="headline">When should it start?</h1>
          <p className="subtitle">Pick a free time, or choose any time with Other.</p>
          {!fromReview && (
            <div className="chip">{draftName}<span className="dot">·</span>{draft.dur} min<span className="dot">·</span>{draft.repeat}<span className="sep" />
              <button className="change" onClick={() => setScreen('add2')}>Change</button></div>
          )}
          <div className="grid3" style={{ marginTop: 20 }}>
            {TIMES.map((t) => {
              const taken = takenTimes.has(t)
              return (
                <button key={t} disabled={taken} className={'opt time-opt' + (draft.time === t ? ' sel' : '')} style={taken ? { opacity: 0.5 } : null} onClick={() => setDraft({ ...draft, time: t })}>
                  <span className="radio"><Icon name="check" size={12} stroke={3} /></span>
                  <div className="v">{t}</div>
                  <div className={'cap' + (taken ? ' gray' : '')}>{taken ? 'Taken' : 'Free'}</div>
                </button>
              )
            })}
            <OtherTimeTile selected={!!draft.time && !TIMES.includes(draft.time)} time={draft.time}
              onClick={() => setTimePick({ target: 'add', value: draft.time || '14:00' })} />
          </div>
          <div className="panel" style={{ marginTop: 24 }}>
            <ReminderControl on={draft.reminderOn} value={draft.reminder} onToggle={() => setDraft({ ...draft, reminderOn: !draft.reminderOn })} onChange={(v) => setDraft({ ...draft, reminder: v })} />
          </div>
          {draft.time && (clashNote(overlapWith(draft.time, draft.dur)) || (
            <div className="plan-check"><Icon name="checkCircle" size={18} />Fits your plan – nothing else at {fmtTime(draft.time)}</div>
          ))}
        </StepScreen>
      )}

      {screen === 'review' && (
        <StepScreen step={4} title="Review" label="Review · all 3 steps done" onBack={() => setScreen('add3')} onCancel={() => setDialog('discard')}
          bottom={
            <div className="bottombar">
              <div className="bottom-hint">You can undo right after saving.</div>
              <button className="btn primary" onClick={saveNew} disabled={saving} style={saving ? { background: 'var(--grad)', opacity: 0.75 } : null}>
                {saving ? (<><span className="spinner" />Saving…</>) : 'Save to My Day'}
              </button>
            </div>
          }>
          <h1 className="headline">Check your new activity</h1>
          <p className="subtitle">Tap a row to change it.</p>
          <div className="summary">
            <div className="summary-top">
              <div className="ic"><Icon name={draftIcon} size={26} /></div>
              <div className="grow"><div className="t">{draftName}</div><div className="s">{draftInfo}</div></div>
              <button className="pill-edit" onClick={() => editFromReview('add1')}>Edit</button>
            </div>
            <SumRow icon="timer" k="Duration" v={`${draft.dur} min`} onEdit={() => editFromReview('add2')} />
            <SumRow icon="repeat" k="Repeat" v={draft.repeat} onEdit={() => editFromReview('add2')} />
            <SumRow icon="clock" k="Time" v={fmtTime(draft.time)} onEdit={() => editFromReview('add3')} />
            <SumRow icon="bell" k="Reminder" v={reminderLabel(draft.reminderOn, draft.reminder)} onEdit={() => editFromReview('add3')} />
          </div>
          <div className="day-head"><div className="label">In your day</div>{(() => {
            const clash = overlapWith(draft.time, draft.dur)
            return clash
              ? <div className="ok-chip warn"><Icon name="alert" size={14} />Overlaps {clash.name}</div>
              : <div className="ok-chip"><Icon name="checkCircle" size={14} />No clashes</div>
          })()}</div>
          <DayPreview acts={sorted} time={draft.time} name={draftName} />
        </StepScreen>
      )}

      {screen === 'edit' && editAct && editDraft && (
        <div className="screen">
          <TopBar title="Edit activity" onBack={goHome} />
          <div className="scroll"><div className="content" style={{ paddingTop: 6 }}>
            <div className="hero">
              <div className={'big-tile' + (editAct.seededDone ? ' green' : '')}><Icon name={editAct.seededDone ? 'check' : editAct.icon} size={26} stroke={editAct.seededDone ? 3 : 2} /></div>
              <div>
                <div className="t">{editAct.name}</div>
                <div className="s">{editAct.info}</div>
                <div className={'note' + (editAct.seededDone ? ' green' : '')}>{editAct.seededDone ? `Done today at ${editAct.doneAt} · changes start tomorrow` : 'Changes apply from today'}</div>
              </div>
            </div>
            <div className="label">Duration</div>
            <div className="grid4">
              {[5, 10, 15, 20].map((v) => (
                <button key={v} className={'opt mini' + (editDraft.dur === v ? ' sel' : '')} onClick={() => setEditDraft({ ...editDraft, dur: v })}>
                  <span className="radio"><Icon name="check" size={12} stroke={3} /></span>
                  <div className="v">{v}</div><div className="cap">min</div>
                </button>
              ))}
            </div>
            <div className="label">How often</div>
            <Segmented options={REPEATS.map((r) => ({ v: r, label: r }))} value={editDraft.repeat} onChange={(v) => setEditDraft({ ...editDraft, repeat: v })} />
            <div className="label">Start time</div>
            <div className="grid3">
              {editTimeOptions(editAct.baseTime).map((t) => {
                const taken = t !== editAct.baseTime && acts.some((a) => a.id !== editAct.id && a.time === t)
                const busy = !taken && t !== editAct.baseTime && overlapWith(t, editDraft.dur, editAct.id)
                return (
                  <button key={t} disabled={taken} style={taken ? { opacity: 0.5 } : null} className={'opt time-opt' + (editDraft.time === t ? ' sel' : '')} onClick={() => setEditDraft({ ...editDraft, time: t })}>
                    <span className="radio"><Icon name="check" size={12} stroke={3} /></span>
                    <div className="v">{fmtTime(t)}</div>
                    <div className={'cap' + (taken ? ' gray' : busy ? ' warn' : '')}>{t === editAct.baseTime ? 'Usual' : taken ? 'Taken' : busy ? 'Busy' : 'Free'}</div>
                  </button>
                )
              })}
              <OtherTimeTile selected={!editTimeOptions(editAct.baseTime).includes(editDraft.time)} time={editDraft.time}
                onClick={() => setTimePick({ target: 'edit', value: editDraft.time })} />
            </div>
            {clashNote(overlapWith(editDraft.time, editDraft.dur, editAct.id))}
            <div className="panel" style={{ marginTop: 24 }}>
              <ReminderControl on={editDraft.reminderOn} value={editDraft.reminder} onToggle={() => setEditDraft({ ...editDraft, reminderOn: !editDraft.reminderOn })} onChange={(v) => setEditDraft({ ...editDraft, reminder: v })} />
            </div>
          </div></div>
          <div className="bottombar">
            <div className="bottom-hint">{dirty ? 'Unsaved changes · tap Save to apply' : 'No changes yet'}</div>
            <div className="btn-row">
              <button className="btn secondary" onClick={goHome}>Cancel</button>
              <button className="btn primary" disabled={!dirty} onClick={saveEdit}>Save</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'activity' && active && (
        <div className="screen">
          <TopBar title={active.name} onBack={goHome} />
          <div className="scroll"><div className="content" style={{ paddingTop: 6 }}>
            <div className="hero">
              <div className="big-tile"><Icon name={active.icon} size={28} /></div>
              <div>
                <div className="t" style={{ fontSize: 18 }}>{active.desc}</div>
                <div className="s" style={{ fontSize: 15 }}>Today at {fmtTime(active.time)} · {active.dur} min</div>
                {active.status === 'done' && <span className="done-chip"><Icon name="checkCircle" size={13} />Done today · you can do it again</span>}
              </div>
            </div>
            <div className="label">Why it helps</div>
            <div className="benefits">
              {active.benefits.map((b, i) => (
                <div className="benefit" key={b}><span className="bt"><Icon name={['zap', 'target', 'heart'][i]} size={18} /></span>{b}</div>
              ))}
            </div>
            <div className="clock-wrap"><Clock size={190} /></div>
            <div className="caption">{active.dur} min countdown starts when you tap Start</div>
          </div></div>
          <div className="bottombar">
            <button className="btn primary" onClick={startTimer}>Start</button>
            <button className="text-link" onClick={() => { setScreen('home'); showToast('Snoozed', `${active.name} at 9:56`) }}>Remind me later</button>
          </div>
        </div>
      )}

      {screen === 'timer' && active && (
        <div className="screen">
          <TopBar title={active.name} />
          <div className="scroll"><div className="content" style={{ paddingTop: 4 }}>
            {timer.running
              ? <div className="timer-pill run"><span className="d" />Break in progress</div>
              : <div className="timer-pill pause"><Icon name="pause" size={12} />Paused</div>}
            <div className="time-left">Time left</div>
            <div className="countdown">{mmss(timer.left)}</div>
            <div className="progress"><div style={{ width: `${((timer.total - timer.left) / timer.total) * 100}%` }} /></div>
            <div className="elapsed">{mmss(timer.total - timer.left)} of {active.dur} min</div>
            <div className="clock-wrap"><Clock size={200} /></div>
            <div className="caption" style={{ fontSize: 16 }}>{active.desc}</div>
          </div></div>
          <div className="bottombar">
            <div className="bottom-hint">Saved automatically when the timer ends</div>
            <div className="btn-row">
              {timer.running
                ? <button className="btn secondary" onClick={() => setTimer({ ...timer, running: false })}>Pause</button>
                : <button className="btn primary" onClick={() => setTimer({ ...timer, running: true })}>Resume</button>}
              <button className="btn danger" onClick={() => { setTimer({ ...timer, running: false }); setDialog('end') }}>End early</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'done' && active && (
        <div className="screen">
          <div className="scroll">
            <div className="done-card">
              <div className="badge"><Icon name="check" size={36} stroke={2.6} /></div>
              <h2>{result === 'full' ? 'Nicely done!' : 'Break saved'}</h2>
              <p>{result === 'full' ? `You completed ${active.dur} min of ${active.name}.` : `You took ${mmss(timer.total - timer.left)} of ${active.dur} min. Every bit counts.`}</p>
            </div>
            <div className="saved-chip"><Icon name="checkCircle" size={18} />Saved to your Activity Log</div>
          </div>
          <div className="bottombar">
            <button className="btn primary" onClick={() => { setScreen('home'); showToast(result === 'full' ? 'Done' : 'Ended early', `${active.name} at ${fmtTime(active.time)}`) }}>Back to Home</button>
          </div>
        </div>
      )}

      {toast && (screen === 'home') && (
        <div className="toast" style={{ top: 'calc(var(--safe-top) + 74px)' }} role="status">
          <Icon name="checkCircle" size={20} style={{ color: '#34c759', flex: 'none' }} />
          <div className="msg"><b>{toast.title}</b> · {toast.rest}</div>
          {toast.undo && <button className="undo" onClick={undo}>Undo</button>}
        </div>
      )}

      {dialog === 'discard' && (
        <Dialog icon="trash" iconBg="var(--red-soft)" iconColor="var(--red)" title="Discard this activity?" text="Your choices won’t be saved."
          keep="Keep editing" confirm="Discard" onKeep={() => setDialog(null)} onConfirm={goHome} />
      )}
      {dialog === 'end' && (
        <Dialog icon="alert" iconBg="var(--amber-soft)" iconColor="var(--amber)" title="End break early?" text="It will be saved as “Ended early”."
          keep="Keep going" confirm="End now" onKeep={() => { setDialog(null); setTimer({ ...timer, running: true }) }} onConfirm={() => finish('early')} />
      )}

      {timePick && (() => {
        const forEdit = timePick.target === 'edit'
        const dur = forEdit ? editDraft.dur : draft.dur
        return (
          <TimeSheet value={timePick.value} dur={dur} onClose={() => setTimePick(null)}
            clashFor={(t) => overlapWith(t, dur, forEdit ? editAct.id : undefined)}
            onSet={(t) => { if (forEdit) setEditDraft({ ...editDraft, time: t }); else setDraft({ ...draft, time: t }); setTimePick(null) }} />
        )
      })()}
      {sheet === 'ideas' && (
        <Sheet title="Create your own" onClose={() => setSheet(null)}>
          {CUSTOM_IDEAS.map((i) => (
            <button key={i.name} onClick={() => { setDraft({ ...draft, habit: 'custom', customName: i.name, customInfo: i.info }); setSheet(null) }}>
              <div className="habit-tile" style={{ width: 36, height: 36 }}><Icon name="sparkles" size={18} /></div>
              <div style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>{i.name}</div><div className="s">{i.info}</div></div>
            </button>
          ))}
        </Sheet>
      )}
    </div>
  )
}

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

// Quick start-time choices on the Edit screen: an hour either side of the usual time, in 30-min steps.
const editTimeOptions = (base) => [-60, -30, 0, 30, 60].map((d) => toMin(base) + d).filter((m) => m >= 0 && m < 24 * 60).map(fromMin)

// ---------- free time choice ----------
function OtherTimeTile({ selected, time, onClick }) {
  return (
    <button className={'opt time-opt' + (selected ? ' sel' : '')} onClick={onClick}>
      <span className="radio"><Icon name="check" size={12} stroke={3} /></span>
      {selected ? <div className="v">{fmtTime(time)}</div> : <div className="other"><Icon name="clock" size={18} />Other…</div>}
      <div className="cap gray">{selected ? 'Tap to change' : 'Any time'}</div>
    </button>
  )
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'))
const ITEM_H = 40

// iOS-style scroll wheel: scroll (or tap a number) to choose; the middle row is the value.
function Wheel({ items, value, onChange, label }) {
  const ref = useRef(null)
  const timer = useRef(null)
  useLayoutEffect(() => {
    const i = items.indexOf(value)
    if (ref.current && i >= 0) ref.current.scrollTop = i * ITEM_H
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const onScroll = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      if (!ref.current) return
      const i = Math.max(0, Math.min(items.length - 1, Math.round(ref.current.scrollTop / ITEM_H)))
      if (items[i] !== value) onChange(items[i])
    }, 90)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <div className="wheel" ref={ref} onScroll={onScroll} role="listbox" aria-label={label}>
      <div style={{ height: ITEM_H * 2 }} />
      {items.map((it, i) => (
        <div key={it} role="option" aria-selected={it === value} className={'wheel-item' + (it === value ? ' on' : '')}
          onClick={() => { onChange(it); ref.current.scrollTo({ top: i * ITEM_H, behavior: 'smooth' }) }}>{it}</div>
      ))}
      <div style={{ height: ITEM_H * 2 }} />
    </div>
  )
}

function TimeSheet({ value, dur, clashFor, onSet, onClose }) {
  const [h0, m0] = (value || '14:00').split(':')
  const [h, setH] = useState(h0)
  const [m, setM] = useState(MINUTES.includes(m0) ? m0 : String((Math.round(Number(m0) / 5) * 5) % 60).padStart(2, '0'))
  const t = `${h}:${m}`
  const clash = clashFor(t)
  const end = fromMin((toMin(t) + (dur || 0)) % (24 * 60))
  return (
    <Sheet title="Choose a time" onClose={onClose} bare>
      <div className="picker">
        <div className="picker-band" />
        <Wheel items={HOURS} value={h} onChange={setH} label="Hour" />
        <div className="picker-colon">:</div>
        <Wheel items={MINUTES} value={m} onChange={setM} label="Minutes" />
      </div>
      <div className={'picker-note' + (clash ? ' warn' : '')}>
        {clash
          ? (<><Icon name="alert" size={16} />Overlaps with {clash.name} at {fmtTime(clash.time)}</>)
          : (<><Icon name="checkCircle" size={16} />{fmtTime(t)}–{fmtTime(end)} is free</>)}
      </div>
      <button className="btn primary" onClick={() => onSet(t)}>Set {fmtTime(t)}</button>
    </Sheet>
  )
}

// ---------- welcome pages (from the team's Figma welcome frames) ----------
const WELCOME = [
  { title: 'Welcome!', body: 'Better Day helps you plan short, healthy breaks between study sessions — and actually take them.' },
  { title: 'Plan breaks on your timeline', body: 'Tap + Add Activity at the bottom of the screen to plan a new break. Pick a habit and any time you like — you’ll get a gentle reminder before it starts.' },
  { title: 'Take the break, see your progress', body: 'Start with one tap and follow the countdown. Every break is saved — share it so friends can cheer you on.' },
]

function Welcome({ page, setPage, onDone }) {
  const touchX = useRef(null)
  const last = WELCOME.length - 1
  const next = () => (page < last ? setPage(page + 1) : onDone())
  const onTouchStart = (e) => { touchX.current = e.touches[0].clientX }
  const onTouchEnd = (e) => {
    if (touchX.current == null) return
    const dx = e.changedTouches[0].clientX - touchX.current
    touchX.current = null
    if (dx < -50 && page < last) setPage(page + 1)
    if (dx > 50 && page > 0) setPage(page - 1)
  }
  return (
    <div className="screen welcome" key={page} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="scroll">
        {page === 0 ? (
          <div className="wl-hero">
            <span className="wl-bubble b1" /><span className="wl-bubble b2" /><span className="wl-bubble b3" />
            <button className="wl-skip light" onClick={onDone}>Skip</button>
            <div className="wl-icon"><AppIcon /></div>
            <div className="wl-wordmark">Better <b>Day</b></div>
            <div className="wl-tag">Small breaks. Better days.</div>
          </div>
        ) : (
          <div className="wl-top">
            <button className="circle-btn" onClick={() => setPage(page - 1)} aria-label="Back"><Icon name="chevronLeft" size={22} /></button>
            {page < last && <button className="wl-skip" onClick={onDone}>Skip</button>}
          </div>
        )}
        {page === 1 && <TimelineIllustration />}
        {page === 2 && <BreakIllustration />}
        <div className="wl-text">
          <h1>{WELCOME[page].title}</h1>
          <p>{WELCOME[page].body}</p>
          <div className="wl-dots">
            {WELCOME.map((w, i) => <button key={w.title} className={i === page ? 'on' : ''} aria-label={`Page ${i + 1}`} onClick={() => setPage(i)} />)}
          </div>
        </div>
      </div>
      <div className="bottombar"><button className="btn primary" onClick={next}>{page < last ? 'Next' : 'Get started'}</button></div>
    </div>
  )
}

// App icon used on the welcome page (same mark as the header logo, on a white tile).
function AppIcon() {
  return (
    <svg width="58" height="58" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <circle cx="24" cy="24" r="20.5" stroke="#E3E7EE" strokeWidth="3.2" />
      <path d="M24 3.5A20.5 20.5 0 0 1 41.75 34.25" stroke="#0088FF" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M17 31.5a7 7 0 0 1 14 0z" fill="#FFB020" />
      <path d="M12.5 31.5H35.5" stroke="#111827" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M24 21.5V18.5M16.93 24.43L14.81 22.31M31.07 24.43L33.19 22.31" stroke="#FFB020" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

function TimelineIllustration() {
  const rows = [
    { side: 'left', name: 'Screen Break', icon: 'eye', dur: 10, time: '10:00' },
    { side: 'right', name: 'Walk Outside', icon: 'sun', dur: 20, time: '16:00' },
    { side: 'left', name: 'Stretch', icon: 'stretch', dur: 5, time: '18:00' },
  ]
  return (
    <div className="wl-card" aria-hidden="true">
      <div className="wl-tl">
        <div className="wl-line" />
        <span className="wl-chip"><Icon name="bell" size={12} />Reminder 5 min before</span>
        {rows.map((r) => (
          <div className="wl-row" key={r.name}>
            <div className={'wl-mini ' + r.side}>
              <div className="n">{r.name}</div>
              <div className="m"><span className="tile"><Icon name={r.icon} size={12} /></span>{r.dur} min</div>
            </div>
            <div className={'wl-time ' + r.side}>{r.time}</div>
          </div>
        ))}
        <div className="wl-add"><Icon name="plus" size={14} stroke={2.4} />Add Activity</div>
      </div>
    </div>
  )
}

function BreakIllustration() {
  return (
    <div className="wl-card center" aria-hidden="true">
      <div className="timer-pill run" style={{ marginTop: 0 }}><span className="d" />Break in progress</div>
      <div className="time-left" style={{ marginTop: 10 }}>Time left</div>
      <div className="countdown" style={{ fontSize: 56 }}>4:59</div>
      <div className="progress" style={{ margin: '10px 4px 0' }}><div style={{ width: '20%' }} /></div>
      <div className="saved-chip" style={{ marginTop: 16 }}><Icon name="checkCircle" size={16} />Saved to your Activity Log</div>
      <div className="wl-cheer">
        <span className="av">M</span>
        <div><div className="n">Maya cheered your break</div><div className="s"><Icon name="heart" size={12} style={{ color: 'var(--red)' }} />Keep it up! · just now</div></div>
      </div>
    </div>
  )
}

// ---------- Home ----------
function Home({ acts, editMode, onToggleEdit, onCard, onAdd, onReset }) {
  return (
    <div className="screen home">
      <header className="home-header">
        <button className="glass-btn" onClick={onToggleEdit} aria-pressed={editMode}>{editMode ? 'Done' : 'Edit'}</button>
        <div className="logo"><LogoMark size={36} /><span className="wordmark">Better <b>Day</b></span></div>
        <span className="header-spacer" />
      </header>
      {editMode && (
        <div className="edit-banner"><Icon name="pencil" size={16} />Edit mode · tap an activity to change its time or length</div>
      )}
      <div className="scroll">
        <div className="today-row">
          <span><b>Today</b> · Tue 27 Oct</span>
          <span className="sync-chip"><Icon name="checkCircle" size={14} style={{ color: 'var(--green)' }} />Synced just now</span>
        </div>
        <div className="timeline">
          <div className="timeline-line" />
          {acts.map((a, i) => {
            const side = i % 2 === 0 ? 'right' : 'left'
            return (
              <div className="tl-row" key={a.id}>
                <div className="tl-tick" style={side === 'right' ? { left: 'calc(50% + 1px)' } : { right: 'calc(50% + 1px)' }} />
                <div className="tl-time" style={side === 'right' ? { right: 'calc(50% + 22px)' } : { left: 'calc(50% + 22px)' }}>{fmtHome(a.time)}</div>
                <ActivityCard a={a} side={side} editMode={editMode} onClick={() => onCard(a.id)} />
              </div>
            )
          })}
        </div>
        <button className="reset-link" onClick={onReset}>Reset demo data</button>
        <div className="home-bottom-space" />
      </div>
      {/* Pinned above the navigation bar so it is always visible, however long the day is. */}
      <button className="add-fab" onClick={onAdd}><Icon name="plus" size={20} stroke={2.6} />Add Activity</button>
      <nav className="tabbar" aria-label="Main">
        <div className="tab active"><Icon name="house" size={24} />Home</div>
        <div className="tab"><Icon name="users" size={24} />Friends</div>
        <div className="tab"><Icon name="history" size={24} />Activity Log</div>
        <div className="tab"><Icon name="gear" size={24} />Settings</div>
      </nav>
    </div>
  )
}

function ActivityCard({ a, side, editMode, onClick }) {
  const doneSeed = a.seededDone
  return (
    <button className={`card ${side}${doneSeed ? ' done' : ''}${a.isNew ? ' is-new' : ''}`} onClick={onClick}>
      {a.isNew && <span className="card-tag new">New</span>}
      {!doneSeed && a.status === 'done' && <span className="card-tag done"><Icon name="checkCircle" size={12} />Done</span>}
      {a.status === 'early' && <span className="card-tag early"><Icon name="alert" size={12} />Ended early</span>}
      <div className="card-head">
        <span className="card-title">{a.name}</span>
        {editMode ? <span className="pencil-badge"><Icon name="pencil" size={13} /></span> : <Icon name="chevronRight" size={18} className="chev" />}
      </div>
      <div className="card-meta">
        {doneSeed
          ? (<><span className="tile green"><Icon name="check" size={16} stroke={3} /></span>Done · {a.doneAt}</>)
          : (<><span className="tile"><Icon name={a.icon} size={16} /></span>{a.dur} min{a.reminderOn && <Icon name="bell" size={14} style={{ color: 'var(--tab-blue)' }} />}</>)}
      </div>
    </button>
  )
}

// ---------- shared pieces ----------
// iOS-style status bar; only visible when the app is shown in a phone frame on a computer.
function StatusBar({ light }) {
  return (
    <div className={'device-status' + (light ? ' light' : '')} aria-hidden="true">
      <span>9:41</span>
      <span className="icons">
        <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" /><rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" /></svg>
        <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor"><path d="M8 2.6c2.2 0 4.2.8 5.7 2.2l1.2-1.3C13 1.8 10.6.8 8 .8S3 1.8 1.1 3.5l1.2 1.3C3.8 3.4 5.8 2.6 8 2.6zm0 3.6c1.2 0 2.3.4 3.2 1.2l1.2-1.3C11.2 5 9.7 4.4 8 4.4S4.8 5 3.6 6.1l1.2 1.3c.9-.8 2-1.2 3.2-1.2zM8 9.8 10 7.7c-.5-.4-1.2-.7-2-.7s-1.5.3-2 .7z" /></svg>
        <svg width="27" height="13" viewBox="0 0 27 13" fill="none"><rect x="0.5" y="0.5" width="23" height="12" rx="3.5" stroke="currentColor" opacity="0.4" /><rect x="2" y="2" width="20" height="9" rx="2" fill="currentColor" /><path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2z" fill="currentColor" opacity="0.4" /></svg>
      </span>
    </div>
  )
}

function TopBar({ title, onBack, action, onAction }) {
  return (
    <div className="topbar">
      <div className="topbar-row">
        <div>{onBack && <button className="circle-btn" onClick={onBack} aria-label="Back"><Icon name="chevronLeft" size={22} /></button>}</div>
        <div className="topbar-title">{title}</div>
        <div style={{ justifySelf: 'end' }}>{action && <button className="topbar-action" onClick={onAction}>{action}</button>}</div>
      </div>
    </div>
  )
}

function StepScreen({ step, title = 'New Activity', label, onBack, onCancel, showCancel = true, bottom, children }) {
  return (
    <div className="screen">
      <div className="topbar">
        <div className="topbar-row">
          <div><button className="circle-btn" onClick={onBack} aria-label="Back"><Icon name="chevronLeft" size={22} /></button></div>
          <div className="topbar-title">{title}</div>
          {showCancel ? <button className="topbar-action" onClick={onCancel}>Cancel</button> : <span />}
        </div>
        <div className="stepbars">{[1, 2, 3].map((n) => <span key={n} className={n <= step ? 'on' : ''} />)}</div>
        <div className="step-label">{step <= 3 ? `Step ${step} of 3 · ${label}` : label}</div>
      </div>
      <div className="scroll"><div className="content">{children}</div></div>
      {bottom}
    </div>
  )
}

function StepBottom({ ok, hint, okText, nextLabel = 'Confirm & continue', fromReview, onNext, onCancelEdit, onConfirmEdit }) {
  return (
    <div className="bottombar">
      <div className={'bottom-hint' + (ok ? ' ok' : '')}>
        {ok ? (<><Icon name="checkCircle" size={16} style={{ color: 'var(--green)' }} />{okText}</>) : hint}
      </div>
      {fromReview ? (
        <div className="btn-row">
          <button className="btn secondary" onClick={onCancelEdit}>Cancel</button>
          <button className="btn primary" disabled={!ok} onClick={onConfirmEdit}>Confirm</button>
        </div>
      ) : (
        <button className="btn primary" disabled={!ok} onClick={onNext}>{nextLabel}</button>
      )}
    </div>
  )
}

function Segmented({ options, value, onChange }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map((o) => (
        <button key={o.v} role="radio" aria-checked={value === o.v} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)}>{o.label}</button>
      ))}
    </div>
  )
}

function ReminderControl({ on, value, onToggle, onChange }) {
  return (
    <>
      <div className="rem-head">
        <div className="rem-icon"><Icon name="bell" size={20} /></div>
        <div className="grow"><div className="t">Remind me</div><div className="s">A notification before it starts</div></div>
        <button className={'switch' + (on ? ' on' : '')} role="switch" aria-checked={on} aria-label="Remind me" onClick={onToggle} />
      </div>
      {on
        ? <div className="rem-body"><Segmented options={REMINDERS} value={value} onChange={onChange} /></div>
        : <div className="rem-off">No reminder for this activity.</div>}
    </>
  )
}

function SumRow({ icon, k, v, onEdit }) {
  return (
    <button className="sum-row" onClick={onEdit}>
      <Icon name={icon} size={20} className="ri" />
      <span className="k">{k}</span>
      <span className="v">{v}</span>
      <span className="e">Edit<Icon name="chevronRight" size={16} /></span>
    </button>
  )
}

function DayPreview({ acts, time, name }) {
  const t = toMin(time)
  const prev = [...acts].reverse().find((a) => toMin(a.time) < t)
  const next = acts.find((a) => toMin(a.time) > t)
  return (
    <div className="day-card">
      {prev && <div className="day-row"><span className="t">{prev.time}</span><span className="dot" /><span className="n">{prev.name}</span></div>}
      <div className="day-row new"><span className="t">{time}</span><span className="dot" /><span className="n">{name}<span className="new-pill">New</span></span></div>
      {next && <div className="day-row"><span className="t">{next.time}</span><span className="dot" /><span className="n">{next.name}</span></div>}
    </div>
  )
}

function Dialog({ icon, iconBg, iconColor, title, text, keep, confirm, onKeep, onConfirm }) {
  return (
    <div className="overlay" role="dialog" aria-modal="true">
      <div className="dialog">
        <div className="ic" style={{ background: iconBg, color: iconColor }}><Icon name={icon} size={22} /></div>
        <h3>{title}</h3>
        <p>{text}</p>
        <div className="row">
          <button style={{ background: 'var(--soft)', color: 'var(--blue)' }} onClick={onKeep}>{keep}</button>
          <button style={{ background: 'var(--red-soft)', color: 'var(--red)' }} onClick={onConfirm}>{confirm}</button>
        </div>
      </div>
    </div>
  )
}

function Sheet({ title, onClose, bare, children }) {
  return (
    <div className="overlay bottom" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="grabber" />
        <div className="sheet-head"><h3>{title}</h3><button className="topbar-action" onClick={onClose}>Close</button></div>
        <div className={bare ? 'sheet-body' : 'sheet-list'}>{children}</div>
      </div>
    </div>
  )
}
