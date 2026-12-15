// @flow

import EventsAPI from 'api/EventsAPI';
import {
  formatRange,
  categoryLabel,
  checkInOpen,
  RsvpButtons,
  CheckInDialog
} from './shared';

import React, { PureComponent } from 'react';
import Dialog from 'material-ui/Dialog';
import FlatButton from 'material-ui/FlatButton';
import RaisedButton from 'material-ui/RaisedButton';
import Checkbox from 'material-ui/Checkbox';
import TextField from 'material-ui/TextField';

type Props = {
  eventId: string,
  categories: Array<string>,
  notify: (string | Error) => void,
  onBack: () => void,
  onEdit: (Object) => void
};

type State = {
  event: ?Object,
  members: Array<Object>,
  attendanceOpen: boolean,
  search: string,
  confirmDelete: boolean,
  checkingIn: boolean
};

export class EventDetail extends PureComponent<Props, State> {
  state = {
    event: null,
    members: [],
    attendanceOpen: false,
    search: '',
    confirmDelete: false,
    checkingIn: false
  };

  componentDidMount() {
    this.load();
  }

  componentDidUpdate(prevProps: Props) {
    if (prevProps.eventId !== this.props.eventId) this.load();
  }

  load = () => {
    EventsAPI.getEvent(this.props.eventId)
    .then((res) => this.setState({ event: res.data }))
    .catch((error) => {
      this.props.notify(error);
      this.props.onBack();
    });
  }

  rsvp = (response: 'going' | 'maybe' | 'no') => {
    const { event } = this.state;
    if (!event) return;
    EventsAPI.rsvp(event.id, response).then(this.load).catch(this.props.notify);
  }

  checkIn = (code: string) => {
    const { event } = this.state;
    if (!event) return;
    EventsAPI.checkIn(event.id, code)
    .then(() => {
      this.setState({ checkingIn: false });
      this.props.notify('You\'re checked in.');
      this.load();
    })
    .catch(this.props.notify);
  }

  openAttendance = () => {
    this.setState({ attendanceOpen: true, search: '' });
    if (this.state.members.length === 0) {
      EventsAPI.getMembers()
      .then((res) => this.setState({ members: res.data }))
      .catch(this.props.notify);
    }
  }

  toggleAttendance = (member: Object, present: boolean) => {
    const { event } = this.state;
    if (!event) return;
    EventsAPI.setAttendance(event.id, member.displayName, present)
    .then(this.load)
    .catch(this.props.notify);
  }

  resetCode = () => {
    const { event } = this.state;
    if (!event) return;
    const { title, description, location, category, start, end, capacity } = event;
    EventsAPI.updateEvent(event.id, { title, description, location, category, start, end, capacity }, true)
    .then(() => {
      this.props.notify('New check-in code made.');
      this.load();
    })
    .catch(this.props.notify);
  }

  deleteEvent = () => {
    const { event } = this.state;
    if (!event) return;
    EventsAPI.deleteEvent(event.id)
    .then(() => {
      this.props.notify('Event deleted.');
      this.props.onBack();
    })
    .catch(this.props.notify);
  }

  renderPeople(title: string, people: Array<Object>) {
    if (people.length === 0) return null;
    return (
      <div className="event-people">
        <div className="event-people-title">{title} ({people.length})</div>
        <div className="event-people-list">
          {people.map((p) => <span className="event-person" key={p.displayName}>{p.name}</span>)}
        </div>
      </div>
    );
  }

  renderAttendanceDialog() {
    const { event, members, attendanceOpen, search } = this.state;
    if (!event) return null;
    const present = new Set(event.attendance.map((a) => a.displayName));
    const query = search.trim().toLowerCase();
    const visible = members.filter((m) => !query || m.name.toLowerCase().includes(query));

    return (
      <Dialog
        title={`Attendance · ${present.size} here`}
        open={attendanceOpen}
        onRequestClose={() => this.setState({ attendanceOpen: false })}
        autoScrollBodyContent
        actions={[<FlatButton label="Done" primary onClick={() => this.setState({ attendanceOpen: false })} />]}
      >
        <TextField
          floatingLabelText="Search"
          value={search}
          onChange={(e, value) => this.setState({ search: value })}
          fullWidth
        />
        {members.length === 0 && <p className="dues-dialog-help">Loading members…</p>}
        {visible.map((m) => (
          <Checkbox
            key={m.displayName}
            label={m.name}
            checked={present.has(m.displayName)}
            onCheck={(e, checked) => this.toggleAttendance(m, checked)}
            style={{ margin: '6px 0' }}
          />
        ))}
      </Dialog>
    );
  }

  render() {
    const { onBack, onEdit } = this.props;
    const { event, confirmDelete, checkingIn } = this.state;

    if (!event) {
      return <p className="dues-empty">Loading…</p>;
    }

    const upcoming = event.end >= Date.now();
    const open = checkInOpen(event);
    const full = event.capacity && event.rsvpCounts.going >= event.capacity && event.myRsvp !== 'going';

    return (
      <div className="dues-content">
        <div className="dues-roster-header">
          <FlatButton label="← Events" onClick={onBack} />
          {event.isManager && (
            <div>
              <FlatButton label="Edit" onClick={() => onEdit(event)} />
              <FlatButton label="Delete" secondary onClick={() => this.setState({ confirmDelete: true })} />
            </div>
          )}
        </div>

        <div className="dues-card">
          <div className="dues-card-top">
            <div className="dues-card-title event-detail-title">{event.title}</div>
            <span className={`event-category event-category-${event.category}`}>
              {categoryLabel(event.category)}
            </span>
          </div>
          <div className="dues-card-sub">{formatRange(event.start, event.end)}</div>
          {event.location && <div className="dues-card-sub">{event.location}</div>}
          {event.description && <p className="dues-card-description">{event.description}</p>}

          {upcoming && (
            <div className="event-actions">
              <RsvpButtons value={event.myRsvp} full={full} onChange={this.rsvp} />
              {open && !event.checkedIn && !event.isManager && (
                <RaisedButton label="Check in" secondary onClick={() => this.setState({ checkingIn: true })} />
              )}
            </div>
          )}
          {event.checkedIn && <div className="event-checked-in">You checked in.</div>}
        </div>

        {event.isManager && (
          <div className="dues-card event-manager-card">
            <div className="event-code-label">Check-in code</div>
            <div className="event-code">{event.checkInCode}</div>
            <p className="dues-dialog-help">
              Show this at the event. Members can use it from an hour before
              until two hours after.
            </p>
            <div className="event-manager-actions">
              <RaisedButton label={`Take attendance (${event.attendanceCount})`} primary onClick={this.openAttendance} />
              <FlatButton label="New code" onClick={this.resetCode} />
            </div>
          </div>
        )}

        <div className="dues-card">
          {this.renderPeople('Checked in', event.attendance)}
          {this.renderPeople('Going', event.rsvps.going)}
          {this.renderPeople('Maybe', event.rsvps.maybe)}
          {this.renderPeople('Can\'t go', event.rsvps.no)}
          {event.attendance.length + event.rsvps.going.length + event.rsvps.maybe.length + event.rsvps.no.length === 0 && (
            <p className="dues-dialog-help">No RSVPs yet.</p>
          )}
        </div>

        {this.renderAttendanceDialog()}
        <CheckInDialog
          event={checkingIn ? event : null}
          onClose={() => this.setState({ checkingIn: false })}
          onSubmit={this.checkIn}
        />
        <Dialog
          title="Delete this event?"
          open={confirmDelete}
          onRequestClose={() => this.setState({ confirmDelete: false })}
          actions={[
            <FlatButton label="Cancel" onClick={() => this.setState({ confirmDelete: false })} />,
            <FlatButton label="Delete" secondary onClick={this.deleteEvent} />
          ]}
        >
          RSVPs and attendance for this event will be deleted too.
        </Dialog>
      </div>
    );
  }
}
