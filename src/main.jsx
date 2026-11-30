import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createSession } from './session.js';
import { voiceSupported, usesWhisper } from './voice.js';
import demo from './demo.json';
import './styles.css';

const labels = { en: 'English', hi: 'हिन्दी', kn: 'ಕನ್ನಡ', ta: 'தமிழ்' };

function Map({ pin, preview }) {
  const destination = preview || pin;
  if (!destination) return null;
  const points = [...demo.landmarks, demo.rider];
  const xs = points.map((point) => point.lng);
  const ys = points.map((point) => point.lat);
  const position = ({ lat, lng }) => ({
    left: `${8 + 84 * (lng - Math.min(...xs)) / (Math.max(...xs) - Math.min(...xs))}%`,
    top: `${8 + 84 * (Math.max(...ys) - lat) / (Math.max(...ys) - Math.min(...ys))}%`,
  });
  return <section className="map panel" aria-label="Simulated navigation">
    <div className="map-grid" aria-hidden="true">
      {demo.landmarks.map((point) => <span className="dot" key={point.name} style={position(point)} />)}
      <span className="dot rider" style={position(demo.rider)} />
      <span className="dot pin" style={position(destination)} />
    </div>
    <p>{preview ? 'Proposed pin' : 'Pinned destination'} · <strong>{destination.name}</strong></p>
  </section>;
}

function App() {
  const [snapshot, setSnapshot] = useState(null);
  const [session] = useState(() => createSession(setSnapshot));
  const [input, setInput] = useState('');
  const view = snapshot || session.view;

  useEffect(() => {
    const online = () => session.flush();
    const hide = () => session.stop();
    session.flush(false);
    window.addEventListener('online', online);
    window.addEventListener('pagehide', hide);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('pagehide', hide);
      session.leave();
    };
  }, [session]);

  function submit(event) {
    event.preventDefault();
    const text = input.trim();
    if (!text || view.riding) return;
    session.transcript(text);
    setInput('');
  }

  return <>
    <header className="top">
      <h1 className="brand"><span aria-hidden="true">◖)))</span> Saarthi</h1>
      <span className="badge">{view.riding ? 'Riding mode' : (usesWhisper ? 'Whisper voice' : 'Rider demo')}</span>
    </header>
    <main>
      <div className="section-top">
        <p>{view.shift ? 'Shift online' : 'Shift offline'}</p>
        <div className={'status ' + (view.listening ? 'active' : '')}><i />{view.status}</div>
      </div>
      <section className="voice-card panel" aria-label="Latest voice prompt">
        <p className="prompt" role="status" lang={view.lang}>{view.card}</p>
        {view.voiceError && <p className="muted">Browser error · {view.voiceError}</p>}
        {view.heard && <p className="muted transcript">{view.interim ? 'Heard so far' : 'Heard'} · {view.heard}</p>}
        <div className={view.loud ? 'meter loud' : 'meter'} role="meter" aria-label="Road noise" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={Math.round(view.level * 100)}><span style={{ width: `${view.level * 100}%` }} /></div>
      </section>
      {(view.listening || view.riding)
        ? <button className="primary stop" onClick={session.stop}>Stop</button>
        : <button className="primary" disabled={!voiceSupported} onClick={session.start}>Start voice</button>}
      {!view.riding && view.choices.length > 0 && <div className="actions" aria-label="Answer the current prompt">
        {view.choices.map((label, choice) => <button key={label} onClick={() => session.selectOption(choice)}>{choice + 1}. {label}</button>)}
      </div>}
      {view.pending && <section className="panel pending" aria-label="Message preview">
        <strong>To {view.pending.name}</strong>
        <p>{view.pending.text}</p>
        {view.pending.translation !== view.pending.text && <p className="muted">{view.pending.translation}</p>}
        {!view.riding && <button onClick={session.cancel}>Cancel message</button>}
      </section>}
      {view.call && <section className="panel call" aria-label="Simulated call">
        <p className="muted">{view.call.status} · Simulated call</p>
        <h2>{view.call.name}</h2>
        {!view.riding && view.call.status !== 'Incoming' && <button disabled={Boolean(view.pending)} onClick={session.endCall}>End call</button>}
      </section>}
      <Map pin={view.pin} preview={view.preview} />
      {view.chat.length > 0 && <section className="thread" aria-label="Messages">
        {view.chat.map((message, i) => <article className={message.incoming ? 'bubble' : 'bubble outgoing'} key={i}>
          <div className="message-label">{message.incoming ? 'From' : 'To'} {message.name} {message.incoming ? '' : message.queued ? '· Queued' : '· ✓ Demo sent'}</div>
          <div>{message.text}</div>
          {message.translation && message.translation !== message.text && <small>{message.translation}</small>}
        </article>)}
      </section>}
      {!view.riding && <>
        <section className="controls panel" aria-label="Stationary controls">
          {usesWhisper && <p className="muted">Start voice sends short speech clips to this demo’s host for transcription.</p>}
          <label htmlFor="language">Rider language</label>
          <select id="language" disabled={Boolean(view.pending)} value={view.setup ? '' : view.lang} onChange={(event) => session.choose(event.target.value)}>
            <option value="" disabled>Choose language</option>
            {Object.entries(labels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
          <div className="actions">
            <button disabled={Boolean(view.pending)} onClick={session.message}>Simulate customer message</button>
            <button disabled={Boolean(view.pending)} onClick={session.incomingCall}>Simulate incoming call</button>
          </div>
          <button disabled={Boolean(view.pending)} onClick={session.showMenu}>Show voice options</button>
          <form onSubmit={submit}>
            <label htmlFor="test">Test input</label>
            <div className="input-row">
              <input id="test" autoComplete="off" placeholder={view.setup ? 'Kannada, Hindi, Tamil or English' : 'Saarthi, shift shuru'} value={input} onChange={(event) => setInput(event.target.value)} />
              <button type="submit">Run</button>
            </div>
          </form>
          <label className="checkbox"><input type="checkbox" onChange={(event) => session.noise(event.target.checked)} /> Simulate loud road noise</label>
        </section>
        <details className="panel log">
          <summary>Developer log</summary>
          <p className="muted">Source locale · Transcript · Confidence · Detected language · Intent · Alternatives</p>
          <pre>{view.log.join('\n') || 'Waiting for input.'}</pre>
        </details>
      </>}
    </main>
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
