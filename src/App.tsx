import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { fetchUserAttributes, getCurrentUser, signInWithRedirect, signOut } from 'aws-amplify/auth';
import { Hub } from 'aws-amplify/utils';
import { api, type GroupDetail, type GroupSummary, type Recipient } from './api';

type User = { name: string; email: string };
type Route = { page: 'home' } | { page: 'group'; groupId: string } | { page: 'join'; code: string };

const PENDING_JOIN = 'santa.pendingJoin';

function parseRoute(hash: string): Route {
  const [, kind, value] = hash.replace(/^#/, '').split('/');
  if (kind === 'g' && value) return { page: 'group', groupId: value };
  if (kind === 'join' && value) return { page: 'join', code: value.toUpperCase() };
  return { page: 'home' };
}

const go = (hash: string) => {
  window.location.hash = hash;
};

export default function App() {
  const [user, setUser] = useState<User | null | 'loading'>('loading');
  const [authError, setAuthError] = useState('');
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));

  const loadUser = useCallback(async () => {
    try {
      await getCurrentUser();
      const attrs = await fetchUserAttributes();
      setUser({ name: attrs.name ?? attrs.given_name ?? attrs.email ?? 'Santa', email: attrs.email ?? '' });
      const pending = sessionStorage.getItem(PENDING_JOIN);
      if (pending) {
        sessionStorage.removeItem(PENDING_JOIN);
        go(`/join/${pending}`);
      }
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    void loadUser();
    const stop = Hub.listen('auth', ({ payload }) => {
      if (payload.event === 'signInWithRedirect' || payload.event === 'signedIn') void loadUser();
      if (payload.event === 'signedOut') setUser(null);
      if (payload.event === 'signInWithRedirect_failure') setAuthError('Google sign-in did not finish. Please try again.');
    });
    const onHash = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => {
      stop();
      window.removeEventListener('hashchange', onHash);
    };
  }, [loadUser]);

  if (user === 'loading') return <Shell><p className="muted center">Warming up the sleigh…</p></Shell>;

  if (!user) {
    return (
      <Shell>
        <Landing
          error={authError}
          joinCode={route.page === 'join' ? route.code : null}
          onSignIn={() => {
            if (route.page === 'join') sessionStorage.setItem(PENDING_JOIN, route.code);
            void signInWithRedirect({ provider: 'Google' });
          }}
        />
      </Shell>
    );
  }

  return (
    <Shell user={user} onSignOut={() => void signOut()}>
      {route.page === 'home' && <Home user={user} />}
      {route.page === 'join' && <JoinPage user={user} code={route.code} />}
      {route.page === 'group' && <GroupPage groupId={route.groupId} />}
    </Shell>
  );
}

// ---------- layout ----------

function Shell({ children, user, onSignOut }: { children: ReactNode; user?: User; onSignOut?: () => void }) {
  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#/">
          <span aria-hidden="true">🎁</span> Secret Santa, Sorted
        </a>
        {user && (
          <div className="who">
            <span className="muted">{user.name}</span>
            <button className="link" onClick={onSignOut}>Sign out</button>
          </div>
        )}
      </header>
      <main className="content">{children}</main>
      <footer className="footer muted">Built on AWS Amplify, Cognito, AppSync, Lambda and DynamoDB · Winter Hacks 2026</footer>
    </div>
  );
}

function Landing({ onSignIn, error, joinCode }: { onSignIn: () => void; error: string; joinCode: string | null }) {
  return (
    <section className="hero">
      <h1>Secret Santa for friends in different cities</h1>
      <p className="lead">
        Set a budget, share a private wishlist, and let the draw pick. Nobody sees who got whom, not even the
        organiser. Someone drops out? Only their Santa's draw changes.
      </p>
      {joinCode && <p className="note">You've been invited to a gift exchange (code <b>{joinCode}</b>). Sign in to join.</p>}
      <button className="google" onClick={onSignIn}>
        <GoogleMark /> Continue with Google
      </button>
      {error && <p className="error">{error}</p>}
      <ul className="features">
        <li><b>Fair draw.</b> Nobody draws themselves or the person they're paired with.</li>
        <li><b>Private wishlists.</b> Only your Santa can read yours.</li>
        <li><b>Late changes, handled.</b> Dropouts and late joiners change one or two draws, not everyone's.</li>
      </ul>
    </section>
  );
}

// ---------- home ----------

function Home({ user }: { user: User }) {
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.myGroups().then((r) => setGroups(r.groups)).catch((e: Error) => setError(e.message));
  }, []);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const { groupId } = await api.createGroup({
        name: String(f.get('name')).trim(),
        budget: Number(f.get('budget')),
        giftDate: String(f.get('giftDate')),
        displayName: String(f.get('displayName')).trim(),
        city: String(f.get('city')).trim(),
      });
      go(`/g/${groupId}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="card">
        <h2>Your gift exchanges</h2>
        {groups === null && !error && <p className="muted">Loading…</p>}
        {groups?.length === 0 && <p className="muted">None yet. Start one below, or open an invite link from a friend.</p>}
        <ul className="group-list">
          {groups?.map((g) => (
            <li key={g.id}>
              <a href={`#/g/${g.id}`}>
                <span className="group-name">{g.name}</span>
                <span className="muted">
                  {g.memberCount} people · ₹{g.budget}
                  {g.isOrganizer ? ' · you organise' : ''}
                </span>
                <span className={`chip ${g.status === 'DRAWN' ? 'chip-red' : ''}`}>{g.status === 'DRAWN' ? 'Drawn' : 'Open'}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>Start a new exchange</h2>
        <form className="form" onSubmit={create}>
          <label>Exchange name<input name="name" required maxLength={60} placeholder="Hostel B-Wing Santa" /></label>
          <div className="row">
            <label>Budget (₹)<input name="budget" type="number" min={50} max={100000} defaultValue={500} required /></label>
            <label>Exchange date<input name="giftDate" type="date" defaultValue="2026-12-25" required /></label>
          </div>
          <div className="row">
            <label>Your name in the group<input name="displayName" required maxLength={40} defaultValue={user.name} /></label>
            <label>Your city<input name="city" required maxLength={40} placeholder="Chennai" /></label>
          </div>
          <button className="primary" disabled={busy}>{busy ? 'Creating…' : 'Create exchange'}</button>
        </form>
        {error && <p className="error">{error}</p>}
      </section>
    </>
  );
}

function JoinPage({ user, code }: { user: User; code: string }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function join(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const { groupId } = await api.joinGroup({
        joinCode: String(f.get('joinCode')).trim().toUpperCase(),
        displayName: String(f.get('displayName')).trim(),
        city: String(f.get('city')).trim(),
      });
      go(`/g/${groupId}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Join a gift exchange</h2>
      <form className="form" onSubmit={join}>
        <label>Invite code<input name="joinCode" required defaultValue={code} maxLength={8} /></label>
        <div className="row">
          <label>Your name in the group<input name="displayName" required maxLength={40} defaultValue={user.name} /></label>
          <label>Your city<input name="city" required maxLength={40} placeholder="Pune" /></label>
        </div>
        <button className="primary" disabled={busy}>{busy ? 'Joining…' : 'Join'}</button>
      </form>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

// ---------- group ----------

function GroupPage({ groupId }: { groupId: string }) {
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api.getGroup(groupId);
      setDetail(d);
      setRecipient(d.group.status === 'DRAWN' ? (await api.myRecipient(groupId)).recipient : null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(fn: () => Promise<{ message?: string }>, after?: () => void) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fn();
      if (r.message) setNotice(r.message);
      if (after) after();
      else await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!detail) return <section className="card">{error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>}</section>;

  const { group, members, exclusions, me } = detail;
  const drawn = group.status === 'DRAWN';
  const nameOf = (id: string) => members.find((m) => m.id === id)?.displayName ?? 'someone';

  return (
    <>
      <section className="card">
        <div className="group-head">
          <div>
            <h2>{group.name}</h2>
            <p className="muted">
              Budget ₹{group.budget}
              {group.giftDate ? ` · exchange on ${new Date(group.giftDate + 'T00:00:00').toDateString()}` : ''}
            </p>
          </div>
          <span className={`chip ${drawn ? 'chip-red' : ''}`}>{drawn ? 'Names drawn' : 'Waiting for the draw'}</span>
        </div>
        {group.isOrganizer && group.joinCode && <InviteBox code={group.joinCode} />}
        {notice && <p className="note">{notice}</p>}
        {error && <p className="error">{error}</p>}
      </section>

      {drawn && recipient && <RevealCard recipient={recipient} budget={group.budget} />}

      <section className="card">
        <h3>Your wishlist</h3>
        <p className="muted small">Only the person who draws you can read this.</p>
        <WishlistEditor
          initial={me.wishlist}
          busy={busy}
          onSave={(w) => act(() => api.updateWishlist(groupId, w).then(() => ({ message: 'Wishlist saved.' })))}
        />
      </section>

      <section className="card">
        <h3>People ({members.length})</h3>
        <ul className="members">
          {members.map((m) => (
            <li key={m.id}>
              <span>
                <b>{m.displayName}</b>
                {m.isMe ? ' (you)' : ''}
                {m.isOrganizer ? ' · organiser' : ''}
                <span className="muted"> · {m.city}</span>
              </span>
              <span className="member-actions">
                <span className={`dot ${m.hasWishlist ? 'dot-on' : ''}`} title={m.hasWishlist ? 'Wishlist added' : 'No wishlist yet'} />
                {group.isOrganizer && !m.isMe && (
                  <ConfirmButton
                    label="Remove"
                    confirm={`Remove ${m.displayName}?`}
                    disabled={busy}
                    onConfirm={() => act(() => api.removeMember(groupId, m.id))}
                  />
                )}
              </span>
            </li>
          ))}
        </ul>
        {!drawn && members.length < 3 && <p className="muted small">The draw needs at least 3 people. Share the invite link.</p>}
      </section>

      {group.isOrganizer && !drawn && exclusions && (
        <section className="card">
          <h3>Pairs who shouldn't draw each other</h3>
          <p className="muted small">Couples, siblings, roommates who already swap gifts. Works both ways.</p>
          <ExclusionsEditor
            members={members}
            exclusions={exclusions}
            busy={busy}
            nameOf={nameOf}
            onSave={(next) => act(() => api.setExclusions(groupId, next).then(() => ({ message: 'Pairs saved.' })))}
          />
          <div className="draw-bar">
            <button className="primary big" disabled={busy || members.length < 3} onClick={() => act(() => api.runDraw(groupId))}>
              {busy ? 'Drawing…' : '🎄 Draw names'}
            </button>
            <span className="muted small">After the draw, even you won't be able to see who got whom.</span>
          </div>
        </section>
      )}

      {!group.isOrganizer && (
        <section className="card subtle">
          <ConfirmButton
            label="Leave this exchange"
            confirm={drawn ? 'Leave? Your Santa gets a new person; nobody else is affected.' : 'Leave this exchange?'}
            disabled={busy}
            onConfirm={() => act(() => api.leaveGroup(groupId), () => go('/'))}
          />
        </section>
      )}
    </>
  );
}

function InviteBox({ code }: { code: string }) {
  const link = `${window.location.origin}/#/join/${code}`;
  const [copied, setCopied] = useState(false);
  return (
    <div className="invite">
      <span>
        Invite code <b className="code">{code}</b>
      </span>
      <button
        className="secondary"
        onClick={() => {
          void navigator.clipboard.writeText(link).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? 'Copied!' : 'Copy invite link'}
      </button>
    </div>
  );
}

function RevealCard({ recipient, budget }: { recipient: Recipient; budget: number }) {
  const [shown, setShown] = useState(false);
  return (
    <section className="card reveal">
      {recipient.changedAt && <p className="note">Plans changed: someone left or joined, so you have a new person. Your old pick no longer applies.</p>}
      <p className="muted">You are the Secret Santa for…</p>
      <button className={`reveal-name ${shown ? 'shown' : ''}`} onClick={() => setShown(!shown)} aria-pressed={shown}>
        {shown ? recipient.displayName : 'Tap to reveal'}
      </button>
      {shown && (
        <div className="reveal-body">
          <p className="muted">
            {recipient.city} · budget ₹{budget}
          </p>
          <h4>Their wishlist</h4>
          {recipient.wishlist ? <p className="wishlist">{recipient.wishlist}</p> : <p className="muted">No wishlist yet. Check back later.</p>}
        </div>
      )}
    </section>
  );
}

function WishlistEditor({ initial, onSave, busy }: { initial: string; onSave: (w: string) => void; busy: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <div className="form">
      <textarea
        rows={4}
        maxLength={1000}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Woollen socks (size 9), a Ruskin Bond book, anything with cardamom…"
      />
      <button className="secondary" disabled={busy || value === initial} onClick={() => onSave(value)}>
        Save wishlist
      </button>
    </div>
  );
}

function ExclusionsEditor({
  members,
  exclusions,
  onSave,
  busy,
  nameOf,
}: {
  members: GroupDetail['members'];
  exclusions: [string, string][];
  onSave: (next: [string, string][]) => void;
  busy: boolean;
  nameOf: (id: string) => string;
}) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const canAdd = a && b && a !== b && !exclusions.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  return (
    <div className="form">
      <ul className="pairs">
        {exclusions.length === 0 && <li className="muted small">No pairs yet.</li>}
        {exclusions.map(([x, y]) => (
          <li key={`${x}-${y}`}>
            {nameOf(x)} ↔ {nameOf(y)}
            <button className="link" disabled={busy} onClick={() => onSave(exclusions.filter(([p, q]) => !(p === x && q === y)))}>
              remove
            </button>
          </li>
        ))}
      </ul>
      <div className="row">
        <select value={a} onChange={(e) => setA(e.target.value)} aria-label="First person">
          <option value="">Person…</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
        </select>
        <select value={b} onChange={(e) => setB(e.target.value)} aria-label="Second person">
          <option value="">…shouldn't draw</option>
          {members.filter((m) => m.id !== a).map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
        </select>
        <button
          className="secondary"
          disabled={busy || !canAdd}
          onClick={() => {
            onSave([...exclusions, [a, b]]);
            setA('');
            setB('');
          }}
        >
          Add pair
        </button>
      </div>
    </div>
  );
}

function ConfirmButton({ label, confirm, onConfirm, disabled }: { label: string; confirm: string; onConfirm: () => void; disabled?: boolean }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button className="link danger" disabled={disabled} onClick={() => setAsking(true)}>{label}</button>;
  return (
    <span className="confirm">
      <span className="small">{confirm}</span>
      <button className="link danger" disabled={disabled} onClick={() => { setAsking(false); onConfirm(); }}>Yes</button>
      <button className="link" onClick={() => setAsking(false)}>Cancel</button>
    </span>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
