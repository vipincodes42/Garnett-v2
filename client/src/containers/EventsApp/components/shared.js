// @flow

import React, { PureComponent } from 'react';
import Dialog from 'material-ui/Dialog';
import FlatButton from 'material-ui/FlatButton';
import TextField from 'material-ui/TextField';

const CATEGORY_LABELS = {
  chapter: 'Chapter',
  social: 'Social',
  professional: 'Professional',
  service: 'Service',
  brotherhood: 'Brotherhood',
  other: 'Other'
};

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] || 'Other';
}

// Mirrors the server: check-in opens an hour before and closes two hours after
export function checkInOpen(event: Object): boolean {
  const now = Date.now();
  return now >= event.start - 60 * 60 * 1000 && now <= event.end + 2 * 60 * 60 * 1000;
}

export function formatRange(start: number, end: number): string {
  const s = new Date(start);
  const e = new Date(end);
  const day = { weekday: 'short', month: 'short', day: 'numeric' };
  const time = { hour: 'numeric', minute: '2-digit' };
  const sameDay = s.toDateString() === e.toDateString();

  return sameDay
    ? `${s.toLocaleDateString('en-US', day)} · ${s.toLocaleTimeString('en-US', time)} – ${e.toLocaleTimeString('en-US', time)}`
    : `${s.toLocaleDateString('en-US', day)} ${s.toLocaleTimeString('en-US', time)} – ${e.toLocaleDateString('en-US', day)} ${e.toLocaleTimeString('en-US', time)}`;
}

// ms timestamp <-> value for <input type="datetime-local">, in local time
export function toLocalInput(ms: ?number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(value: string): number {
  return value ? new Date(value).getTime() : NaN;
}

type RsvpProps = {
  value: ?string,
  full?: boolean,
  onChange: ('going' | 'maybe' | 'no') => void
};

export function RsvpButtons({ value, full, onChange }: RsvpProps) {
  const options = [['going', full ? 'Full' : 'Going'], ['maybe', 'Maybe'], ['no', 'Can\'t go']];
  return (
    <div className="event-rsvp">
      {options.map(([key, label]) => (
        <span
          key={key}
          className={`garnett-chip ${value === key ? 'active' : ''} ${key === 'going' && full ? 'disabled' : ''}`}
          onClick={() => {
            if (!(key === 'going' && full)) onChange(key);
          }}
        >
          {label}
        </span>
      ))}
    </div>
  );
}

type CheckInProps = {
  event: ?Object,
  onClose: () => void,
  onSubmit: (string) => void
};

export class CheckInDialog extends PureComponent<CheckInProps, { code: string }> {
  state = { code: '' };

  componentDidUpdate(prevProps: CheckInProps) {
    if (this.props.event && !prevProps.event) {
      this.setState({ code: '' });
    }
  }

  render() {
    const { event, onClose, onSubmit } = this.props;
    const { code } = this.state;

    return (
      <Dialog
        title={event ? `Check in to ${event.title}` : ''}
        open={Boolean(event)}
        onRequestClose={onClose}
        actions={[
          <FlatButton label="Cancel" onClick={onClose} />,
          <FlatButton label="Check in" primary disabled={code.trim().length < 6} onClick={() => onSubmit(code)} />
        ]}
      >
        <p className="dues-dialog-help">Enter the code shown at the event.</p>
        <TextField
          floatingLabelText="Check-in code"
          value={code}
          maxLength={6}
          autoFocus
          inputStyle={{ textTransform: 'uppercase', letterSpacing: '4px' }}
          onChange={(e, value) => this.setState({ code: value })}
          fullWidth
        />
      </Dialog>
    );
  }
}
