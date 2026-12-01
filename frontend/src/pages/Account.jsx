import { useEffect, useRef, useState } from 'react'
import { api, KIND_NAMES, money } from '../api.js'

// Asks "are you sure?" before changing anything in the AWS account
function ConfirmFix({ finding, scanId, onCancel, onDone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function go() {
    setBusy(true)
    setError(null)
    try {
      const result = await api.fix(scanId, finding.resource_id, finding.fix_action)
      onDone(result.message)
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Confirm">
        <h3>{finding.fix_label}?</h3>
        <p>{finding.title} ({finding.region})</p>
        <p>{finding.fix_warning}</p>
        <p>Saves about {money(finding.monthly_cost)} a month.</p>
        {error && <p className="error">{error}</p>}
        <div className="buttons">
          <button onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="delete" onClick={go} disabled={busy}>{busy ? 'Working...' : 'Yes, do it'}</button>
        </div>
      </div>
    </div>
  )
}

// counts a number up from 0 when it changes, so the totals feel alive
function useCountUp(target, ms = 900) {
  const [value, setValue] = useState(0)
  const frame = useRef()
  useEffect(() => {
    const start = performance.now()
    const tick = (now) => {
      const t = Math.min(1, (now - start) / ms)
      setValue(target * (1 - Math.pow(1 - t, 3)))
      if (t < 1) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [target, ms])
  return value
}

const SHORT = { instance: 'EC2', volume: 'EBS', elastic_ip: 'IP', snapshot: 'SNAP', nat_gateway: 'NAT', load_balancer: 'ELB' }

function RegionBars({ byRegion }) {
  const rows = Object.entries(byRegion).slice(0, 6)
  const max = Math.max(...rows.map(([, c]) => c), 1)
  if (rows.length === 0) return null
  return (
    <div className="regions">
      {rows.map(([region, cost], i) => (
        <div className="region-row" key={region} style={{ animationDelay: `${i * 60}ms` }}>
          <span className="region-name">{region}</span>
          <span className="bar"><i style={{ width: `${(cost / max) * 100}%` }} /></span>
          <span className="region-cost">{money(cost)}</span>
        </div>
      ))}
    </div>
  )
}

function Hero({ report }) {
  const total = useCountUp(report.monthly_total)
  const waste = useCountUp(report.monthly_waste)
  const count = Math.round(useCountUp(report.findings.length, 600))
  const share = report.monthly_total ? Math.min(100, (report.monthly_waste / report.monthly_total) * 100) : 0
  return (
    <div className="hero">
      <div className="hero-main">
        <span className="hero-label">You are wasting every month</span>
        <b className="hero-waste">{money(waste)}</b>
        <div className="meter"><i style={{ width: `${share}%` }} /></div>
        <span className="hero-sub">{share.toFixed(0)}% of your bill{report.monthly_waste > 0 && <> &middot; {money(report.monthly_waste * 12)} a year</>}</span>
      </div>
      <div className="hero-side">
        <div><span className="hero-label">Total per month</span><b>{money(total)}</b></div>
        <div><span className="hero-label">Problems found</span><b>{count}</b></div>
      </div>
    </div>
  )
}

const KIND_COLORS = { nat_gateway: '#c2410c', load_balancer: '#2563eb', elastic_ip: '#0e7490', volume: '#0b6e4f', snapshot: '#a16207', instance: '#334155' }

function WasteDonut({ findings }) {
  const sums = {}
  for (const f of findings) sums[f.kind] = (sums[f.kind] || 0) + f.monthly_cost
  const total = Object.values(sums).reduce((a, b) => a + b, 0)
  if (!total) return <p className="muted small">No waste to split.</p>
  let at = 0
  const parts = Object.entries(sums).sort((a, b) => b[1] - a[1]).map(([kind, v]) => {
    const from = at
    at += (v / total) * 100
    return { kind, v, from, to: at }
  })
  const gradient = parts.map((p) => `${KIND_COLORS[p.kind]} ${p.from}% ${p.to}%`).join(', ')
  return (
    <div className="donut-wrap">
      <div className="donut" style={{ background: `conic-gradient(${gradient})` }}>
        <div className="donut-hole"><b>{findings.length}</b><span>problems</span></div>
      </div>
      <ul className="legend">
        {parts.map((p) => (
          <li key={p.kind}><i style={{ background: KIND_COLORS[p.kind] }} />{KIND_NAMES[p.kind]}<b>{Math.round(((p.to - p.from)))}%</b></li>
        ))}
      </ul>
    </div>
  )
}

function Results({ report, onFix }) {
  const [open, setOpen] = useState(null)
  const [showAll, setShowAll] = useState(false)

  return (
    <>
      <Hero report={report} />
      <div className="split">
        <div><h2>Where your money goes</h2><RegionBars byRegion={report.by_region} /></div>
        <div><h2>Waste by type</h2><WasteDonut findings={report.findings} /></div>
      </div>
      <p className="muted small">
        Scanned {new Date(report.scan.scanned_at).toLocaleString()}, {report.scan.regions} regions
      </p>

      <h2>Problems found</h2>
      {report.findings.length === 0 ? <p className="ok">Nothing is being wasted. All good.</p> : (
        <table>
          <thead className="problems-head"><tr><th>What to do</th><th className="num">Saving per month</th><th /></tr></thead>
          <tbody>
            {report.findings.map((f) => (
              <FindingRows key={f.resource_id} f={f} open={open === f.resource_id}
                onToggle={() => setOpen(open === f.resource_id ? null : f.resource_id)} onFix={onFix} />
            ))}
          </tbody>
        </table>
      )}
      {report.notes.length > 0 && <ul className="muted small">{report.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      {report.buckets_without_lifecycle.length > 0 && (
        <p className="small">S3 buckets with no lifecycle rule: {report.buckets_without_lifecycle.join(', ')}</p>
      )}

      <p>
        <button onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Hide resources' : `Show all resources (${report.inventory.length})`}
        </button>
      </p>

      {showAll && (
        <>
          <h2>Cost by region</h2>
          <table>
            <tbody>
              {Object.entries(report.by_region).map(([region, cost]) => (
                <tr key={region}><td>{region}</td><td className="num">{money(cost)}</td></tr>
              ))}
            </tbody>
          </table>

          <h2>Everything that costs money</h2>
          <div className="scroll">
            <table>
              <thead><tr><th>Region</th><th>Type</th><th>Name / ID</th><th>Details</th><th className="num">Per month</th></tr></thead>
              <tbody>
                {report.inventory.map((r) => (
                  <tr key={r.id}>
                    <td>{r.region}</td>
                    <td>{KIND_NAMES[r.kind]}</td>
                    <td className="id">{r.name || r.id}</td>
                    <td>{r.detail}</td>
                    <td className="num">{money(r.monthly_cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {report.scan.errors.length > 0 && <p className="error small">Could not read: {report.scan.errors.join('; ')}</p>}
    </>
  )
}

function FindingRows({ f, open, onToggle, onFix }) {
  return (
    <>
      <tr>
        <td>
          <button className="link-like" onClick={onToggle} aria-label="Show details">{open ? '-' : '+'}</button>{' '}
          <span className={`kind k-${f.kind}`}>{SHORT[f.kind]}</span>{f.recommendation} <span className="tag">{f.rule}</span>
        </td>
        <td className="num"><span className="pill">{money(f.monthly_cost)}</span></td>
        <td>
          {f.fix_action && onFix && <button className="delete" onClick={() => onFix(f)}>{f.fix_label}</button>}
          {f.fix_action && !onFix && <button className="delete" disabled title="Connect AWS to fix this">{f.fix_label}</button>}
          {!f.fix_action && <span className="small">{f.fix_label}</span>}
        </td>
      </tr>
      {open && (
        <tr className="details">
          <td colSpan="3">
            <p>{f.why}</p>
            <ul>
              {Object.entries(f.evidence).map(([k, v]) => <li key={k}>{k}: {v}</li>)}
              {f.calculation.map((c) => <li key={c}>{c}</li>)}
            </ul>
          </td>
        </tr>
      )}
    </>
  )
}

// Bill Guard: scans again every few minutes and warns when something new starts costing money
function Watch() {
  const [guard, setGuard] = useState(null)
  const [error, setError] = useState(null)
  const lastAlert = useRef(null)

  // show a browser pop-up for alerts we have not seen yet
  function update(g) {
    const newest = g.alerts[0]?.time
    if (newest && lastAlert.current !== null && newest !== lastAlert.current
        && 'Notification' in window && Notification.permission === 'granted') {
      new Notification('New AWS cost', { body: g.alerts[0].text })
    }
    lastAlert.current = newest || ''
    setGuard(g)
  }

  useEffect(() => {
    api.guard().then(update).catch((e) => setError(e.message))
    const timer = setInterval(() => api.guard().then(update).catch(() => {}), 15000)
    return () => clearInterval(timer)
  }, [])

  async function toggle() {
    setError(null)
    try {
      if (!guard.running && 'Notification' in window) Notification.requestPermission()
      update(guard.running ? await api.guardStop() : await api.guardStart())
    } catch (e) {
      setError(e.message)
    }
  }

  if (!guard) return null
  return (
    <div className={`box ${guard.running ? "running" : ""}`}>
      <div className="row">
        <b>Watch for new costs</b>
        <button className={guard.running ? '' : 'primary'} onClick={toggle}>{guard.running ? 'Stop watching' : 'Start watching'}</button>
        <span className="muted small">
          {guard.running
            ? `Checking every ${guard.every_minutes} min. Last check: ${guard.last_check ? new Date(guard.last_check).toLocaleTimeString() : 'running...'}`
            : 'Off'}
        </span>
      </div>
      {error && <p className="error">{error}</p>}
      {guard.error && <p className="error small">Last check failed: {guard.error}</p>}
      {guard.alerts.length > 0 && (
        <table>
          <tbody>
            {guard.alerts.map((a) => (
              <tr key={a.time}>
                <td className="small muted">{new Date(a.time).toLocaleTimeString()}</td>
                <td style={{ whiteSpace: 'pre-line' }}>{a.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

// What changed since the scan before this one: one line, the list on click
function Changes({ scanId }) {
  const [changes, setChanges] = useState(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    api.changes(scanId).then(setChanges).catch(() => setChanges(null))
  }, [scanId])

  if (!changes || !changes.previous) return null
  if (changes.added.length === 0 && changes.removed.length === 0) {
    return <p className="small muted">No changes since the last scan.</p>
  }
  const up = changes.monthly_change > 0
  return (
    <div className="small">
      Since the last scan: {changes.added.length} new, {changes.removed.length} gone,{' '}
      <b className={up ? 'red' : 'green'}>{up ? '+' : '-'}{money(Math.abs(changes.monthly_change))}</b> a month{' '}
      <button className="link-like" onClick={() => setOpen(!open)}>{open ? 'hide' : 'show'}</button>
      {open && (
        <ul>
          {changes.added.map((r) => <li key={r.id}>New: {KIND_NAMES[r.kind]} {r.name || r.id} ({r.region}), {money(r.monthly_cost)}</li>)}
          {changes.removed.map((r) => <li key={r.id}>Gone: {KIND_NAMES[r.kind]} {r.name || r.id} ({r.region})</li>)}
        </ul>
      )}
    </div>
  )
}

export default function Account({ status, scans, onConnect, onScanned }) {
  const [scanId, setScanId] = useState(scans[0]?.id)
  const [report, setReport] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [message, setMessage] = useState(null)
  const [confirming, setConfirming] = useState(null)

  useEffect(() => {
    if (scanId) api.report(scanId).then(setReport).catch((e) => setError(e.message))
  }, [scanId])

  async function scan() {
    setBusy(true)
    setError(null)
    try {
      const { id } = await api.scan()
      await onScanned()
      setScanId(id)
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
  }

  async function fixed(text) {
    setConfirming(null)
    setMessage(text + ' Scanning again...')
    await scan()
    setMessage(text)
  }

  return (
    <>
      <h1>My AWS account</h1>

      {status?.connected ? (
        <div className="row">
          <button className="primary" onClick={scan} disabled={busy}>{busy ? 'Scanning all regions...' : 'Scan all regions'}</button>
          {scans.length > 1 && (
            <select value={scanId || ''} onChange={(e) => setScanId(e.target.value)} aria-label="Saved scans">
              {scans.map((s) => <option key={s.id} value={s.id}>{new Date(s.scanned_at).toLocaleString()}</option>)}
            </select>
          )}
        </div>
      ) : (
        <p>Not connected. <button className="primary" onClick={onConnect}>Connect AWS</button></p>
      )}

      {error && <p className="error">{error}</p>}
      {message && <div className="toast" key={message}>{message}</div>}
      {status?.connected && <Watch />}
      {!report && !busy && <p className="muted">No scan yet. Click Scan all regions to see where your money goes.</p>}
      {report && <Changes scanId={report.scan.id} />}
      {report && <Results report={report} onFix={status?.connected ? setConfirming : null} />}

      {confirming && <ConfirmFix finding={confirming} scanId={scanId} onCancel={() => setConfirming(null)} onDone={fixed} />}
    </>
  )
}
