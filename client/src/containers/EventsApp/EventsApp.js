// @flow

import 'containers/DuesApp/DuesApp.css';
import './EventsApp.css';
import 'containers/PledgeApp/PledgeApp.css';
import EventsAPI from 'api/EventsAPI';
import { errorMessage } from 'helpers/auth';
import { getTabStyle, mapsSelector } from 'helpers/functions';
import { EventForm } from './components/EventForm';
import { EventDetail } from './components/EventDetail';
import {
  formatRange,
  categoryLabel,
  checkInOpen,
  RsvpButtons,
  CheckInDialog
} from './components/shared';
import type { User } from 'api/models';

import React, { PureComponent } from 'react';
import { BottomNavigation, BottomNavigationItem } from 'material-ui/BottomNavigation';
import FontIcon from 'material-ui/FontIcon';
import RaisedButton from 'material-ui/RaisedButton';
import Snackbar from 'material-ui/Snackbar';

type Props = {
  history: RouterHistory,
  state: User
};

type State = {
  index: number,
  loading: boolean,
  events: Array<Object>,
  isManager: boolean,
  categories: Array<string>,
  selectedId: ?string,
  editing: ?Object,
  checkingIn: ?Object,
  detailVersion: number,
  open: boolean,
  message: string
};

export class EventsApp extends PureComponent<Props, State> {
  state = {
    index: 0,
    loading: true,
    events: [],
    isManager: false,
    categories: [],
    selectedId: null,
    editing: null,
    checkingIn: null,
    detailVersion: 0,
    open: false,
    message: ''
  };

  componentDidMount() {
    localStorage.setItem('route', 'events-app');
    this.load();
  }

  get scope(): 'upcoming' | 'past' {
    return this.state.index === 1 ? 'past' : 'upcoming';
  }

  load = () => {
    EventsAPI.getEvents(this.scope)
    .then((res) => {
      const { events, isManager, categories } = res.data;
      this.setState({ events, isManager, categories, loading: false });
    })
    .catch((error) => {
      this.setState({ loading: false });
      this.notify(error);
    });
  }

  notify = (messageOrError: string | Error) => {
    const message = typeof messageOrError === 'string'
      ? messageOrError
      : errorMessage(messageOrError);
    this.setState({ message, open: true });
  }

  select = (index: number) => {
    this.setState({ index, loading: true, selectedId: null }, this.load);
  }

  goHome = () => {
    const { history } = this.props;
    const prevPath = history.location.state || 'home';
    history.push(prevPath);
  }

  rsvp = (event: Object, response: 'going' | 'maybe' | 'no') => {
    EventsAPI.rsvp(event.id, response)
    .then(() => this.load())
    .catch(this.notify);
  }

  checkIn = (code: string) => {
    const { checkingIn } = this.state;
    if (!checkingIn) return;
    EventsAPI.checkIn(checkingIn.id, code)
    .then(() => {
      this.setState({ checkingIn: null });
      this.notify(`Checked in to ${checkingIn.title}.`);
      this.load();
    })
    .catch(this.notify);
  }

  onSaved = (message: string) => {
    // Remount the detail view (if open) so it shows the saved changes
    this.setState({ editing: null, detailVersion: this.state.detailVersion + 1 });
    this.notify(message);
    this.load();
  }

  closeDetail = () => {
    this.setState({ selectedId: null });
    this.load();
  }

  renderCard(event: Object) {
    const { isManager } = this.state;
    const past = this.scope === 'past';
    const full = event.capacity && event.rsvpCounts.going >= event.capacity && event.myRsvp !== 'going';

    return (
      <div className="dues-card" key={event.id}>
        <div className="event-card-body" onClick={() => this.setState({ selectedId: event.id })}>
          <div className="dues-card-top">
            <div>
              <div className="dues-card-title">{event.title}</div>
              <div className="dues-card-sub">{formatRange(event.start, event.end)}</div>
              {event.location && (
                <div className="dues-card-sub">
                  <span
                    className="event-location"
                    onClick={(e) => {
                      e.stopPropagation();
                      mapsSelector(encodeURIComponent(event.location));
                    }}
                  >
                    {event.location}
                  </span>
                </div>
              )}
            </div>
            <span className={`event-category event-category-${event.category}`}>
              {categoryLabel(event.category)}
            </span>
          </div>
          <div className="dues-counts">
            {past
              ? `${event.attendanceCount} attended`
              : `${event.rsvpCounts.going} going · ${event.rsvpCounts.maybe} maybe`}
            {event.capacity > 0 && !past && ` · ${event.capacity} spots`}
            {event.checkedIn && <span className="event-checked-in"> · You checked in</span>}
          </div>
        </div>

        {!past && (
          <div className="event-actions">
            <RsvpButtons value={event.myRsvp} full={full} onChange={(r) => this.rsvp(event, r)} />
            {checkInOpen(event) && !event.checkedIn && (
              <RaisedButton
                label="Check in"
                secondary
                onClick={() => (isManager
                  ? this.setState({ selectedId: event.id })
                  : this.setState({ checkingIn: event }))}
              />
            )}
          </div>
        )}
      </div>
    );
  }

  get body() {
    const { loading, events, isManager, selectedId, categories } = this.state;

    if (selectedId) {
      return (
        <EventDetail
          key={`${selectedId}-${this.state.detailVersion}`}
          eventId={selectedId}
          categories={categories}
          notify={this.notify}
          onBack={this.closeDetail}
          onEdit={(event) => this.setState({ editing: event })}
        />
      );
    }

    if (loading) {
      return <p className="dues-empty">Loading…</p>;
    }

    return (
      <div className="dues-content">
        {isManager && this.scope === 'upcoming' && (
          <div className="dues-toolbar">
            <RaisedButton label="New event" primary onClick={() => this.setState({ editing: {} })} />
          </div>
        )}
        {events.length === 0 && (
          <p className="dues-empty">
            {this.scope === 'past' ? 'No past events yet.' : 'Nothing on the calendar yet.'}
          </p>
        )}
        {events.map((event) => this.renderCard(event))}
      </div>
    );
  }

  render() {
    const { index, editing, checkingIn, categories, open, message } = this.state;

    return (
      <div>
        <div id="events-container" className="with-tabs">
          <span id="back-button" onClick={this.goHome}>←</span>
          <h1 className="dues-app-header">{index === 1 ? 'Past Events' : 'Events'}</h1>
          {this.body}
        </div>

        <BottomNavigation className="bottom-tabs" selectedIndex={index}>
          <BottomNavigationItem
            label={<span style={getTabStyle(index === 0)}>Upcoming</span>}
            icon={<FontIcon style={getTabStyle(index === 0)} className="icon-calendar-empty" />}
            onClick={() => this.select(0)}
          />
          <BottomNavigationItem
            label={<span style={getTabStyle(index === 1)}>Past</span>}
            icon={<FontIcon style={getTabStyle(index === 1)} className="icon-calendar-check-o" />}
            onClick={() => this.select(1)}
          />
        </BottomNavigation>

        <EventForm
          event={editing}
          categories={categories}
          notify={this.notify}
          onClose={() => this.setState({ editing: null })}
          onSaved={this.onSaved}
        />
        <CheckInDialog
          event={checkingIn}
          onClose={() => this.setState({ checkingIn: null })}
          onSubmit={this.checkIn}
        />
        <Snackbar
          open={open}
          message={message}
          action="Close"
          autoHideDuration={4000}
          onActionClick={() => this.setState({ open: false })}
          onRequestClose={() => this.setState({ open: false })}
        />
      </div>
    );
  }
}
