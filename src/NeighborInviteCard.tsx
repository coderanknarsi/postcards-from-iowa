import { useState } from 'react';
import { Check, Copy, Share2, Ticket, Users } from 'lucide-react';
import { APP_NAME } from './brand';
import posthog from './posthog';
import {
  activeInviteCode,
  REFERRAL_REQUIRED_CLEARS,
  REFERRAL_REWARD_COINS,
  type Progress,
} from './progress';
import { referralStatusLine } from './referrals';
import {
  buildNeighborInviteShareText,
  copyTextDirect,
  shareContent,
  shareLinkWithInvite,
} from './share';

export function NeighborInviteCard({
  progress,
  onRedeemCode,
  onTap,
}: {
  progress: Progress;
  onRedeemCode: (rawCode: string) => { ok: boolean; error?: string; unlockedCoins: number };
  onTap: () => void;
}) {
  const myCode = activeInviteCode(progress);
  const [copiedState, setCopiedState] = useState<'none' | 'code' | 'invite'>('none');
  const [enterOpen, setEnterOpen] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const flashCopy = (which: 'code' | 'invite') => {
    setCopiedState(which);
    window.setTimeout(() => setCopiedState((cur) => (cur === which ? 'none' : cur)), 2200);
  };

  const handleCopyCode = async () => {
    onTap();
    if (await copyTextDirect(myCode)) {
      posthog.capture('referral_invite_shared', { method: 'code_copy' });
      flashCopy('code');
    }
  };

  const handleShareInvite = async () => {
    onTap();
    const outcome = await shareContent({
      title: `Invite a Neighbor — ${APP_NAME}`,
      text: buildNeighborInviteShareText(myCode),
      url: shareLinkWithInvite(myCode),
      dialogTitle: 'Invite a Neighbor',
    });
    if (outcome !== 'cancelled') {
      posthog.capture('referral_invite_shared', { method: outcome });
    }
    if (outcome === 'copied') {
      flashCopy('invite');
    }
  };

  const submitCode = (event: React.FormEvent) => {
    event.preventDefault();
    onTap();
    const res = onRedeemCode(codeInput);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.error ?? 'Invalid Neighbor Code.' });
      return;
    }
    setCodeInput('');
    setEnterOpen(false);
    if (res.unlockedCoins > 0) {
      setFeedback({
        kind: 'ok',
        text: `Neighbor Code linked! +${res.unlockedCoins} Coins added!`,
      });
    } else {
      const remaining = Math.max(1, REFERRAL_REQUIRED_CLEARS - progress.cleared.length);
      setFeedback({
        kind: 'ok',
        text: `Neighbor Code linked! Clear ${remaining} more level${remaining === 1 ? '' : 's'} to unlock +${REFERRAL_REWARD_COINS} Coins!`,
      });
    }
  };

  return (
    <section className="invite-neighbor-card" aria-label="Invite a Neighbor">
      <div className="invite-neighbor-top">
        <div className="invite-neighbor-title">
          <span className="invite-neighbor-icon" aria-hidden="true">
            <Users size={18} />
          </span>
          <div>
            <b>Invite a Neighbor</b>
            <small>
              Clear Level {REFERRAL_REQUIRED_CLEARS} &amp; you both get +{REFERRAL_REWARD_COINS} Coins!
            </small>
          </div>
        </div>
        <span className="invite-neighbor-reward">
          <span className="coin-dot" /> +{REFERRAL_REWARD_COINS}
        </span>
      </div>

      <div className="invite-code-row">
        <div className="invite-code-box" aria-label={`Your Neighbor Code: ${myCode}`}>
          <small>YOUR CODE</small>
          <b>{myCode}</b>
        </div>
        <button
          type="button"
          className="invite-copy-btn"
          onClick={() => void handleCopyCode()}
          aria-label="Copy Neighbor Code"
        >
          {copiedState === 'code' ? <Check size={14} /> : <Copy size={14} />}
          {copiedState === 'code' ? 'Copied' : 'Copy'}
        </button>
        <button
          type="button"
          className="chunky chunky-green invite-share-btn"
          onClick={() => void handleShareInvite()}
        >
          <Share2 size={15} /> {copiedState === 'invite' ? 'Invite Copied!' : 'Share'}
        </button>
      </div>

      <div className="invite-neighbor-foot">
        {progress.invitedNeighborsCount > 0 && (
          <span className="invite-count-pill">
            <Users size={12} /> {progress.invitedNeighborsCount} neighbor
            {progress.invitedNeighborsCount === 1 ? '' : 's'} brought in
          </span>
        )}

        {progress.referredByCode ? (
          <span className="invite-status-line">{referralStatusLine(progress)}</span>
        ) : !enterOpen ? (
          <button
            type="button"
            className="invite-enter-toggle"
            onClick={() => {
              onTap();
              setFeedback(null);
              setEnterOpen(true);
            }}
          >
            <Ticket size={13} /> Have a neighbor&apos;s invite code?
          </button>
        ) : null}
      </div>

      {enterOpen && !progress.referredByCode && (
        <form className="invite-redeem-form" onSubmit={submitCode}>
          <input
            value={codeInput}
            maxLength={20}
            placeholder="e.g. IA-7K4M2 or CornFedFox42"
            onChange={(e) => {
              setCodeInput(e.target.value);
              setFeedback(null);
            }}
            aria-label="Neighbor invite code"
          />
          <button type="submit" className="chunky chunky-blue invite-apply-btn" disabled={!codeInput.trim()}>
            Apply
          </button>
          <button
            type="button"
            className="invite-cancel-btn"
            onClick={() => {
              setEnterOpen(false);
              setFeedback(null);
            }}
          >
            Cancel
          </button>
        </form>
      )}

      {feedback && (
        <p className={`invite-feedback ${feedback.kind === 'err' ? 'is-err' : 'is-ok'}`}>{feedback.text}</p>
      )}
    </section>
  );
}
