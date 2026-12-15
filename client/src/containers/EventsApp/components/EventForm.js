// @flow

import EventsAPI from 'api/EventsAPI';
import { categoryLabel, toLocalInput, fromLocalInput } from './shared';

import React, { PureComponent } from 'react';
import Dialog from 'material-ui/Dialog';
import FlatButton from 'material-ui/FlatButton';
import TextField from 'material-ui/TextField';
import SelectField from 'material-ui/SelectField';
import MenuItem from 'material-ui/MenuItem';

type Props = {
  event: ?Object, // null = closed, {} = new, otherwise the event to edit
  categories: Array<string>,
  notify: (string | Error) => void,
  onClose: () => void,
  onSaved: (string) => void
};

type State = {
  title: string,
  description: string,
  location: string,
  category: string,
  start: string,
  end: string,
  capacity: string,
  saving: boolean
};

function defaultTimes() {
  // Next whole hour, two hours long
  const start = new Date();
  start.setHours(start.getHours() + 1, 0, 0, 0);
  return { start: start.getTime(), end: start.getTime() + 2 * 60 * 60 * 1000 };
}

export class EventForm extends PureComponent<Props, State> {
  state = {
    title: '',
    description: '',
    location: '',
    category: 'chapter',
    start: '',
    end: '',
    capacity: '',
    saving: false
  };

  componentDidUpdate(prevProps: Props) {
    const { event } = this.props;
    if (event && event !== prevProps.event) {
      const times = event.id ? event : defaultTimes();
      this.setState({
        title: event.title || '',
        description: event.description || '',
        location: event.location || '',
        category: event.category || 'chapter',
        start: toLocalInput(times.start),
        end: toLocalInput(times.end),
        capacity: event.capacity ? String(event.capacity) : '',
        saving: false
      });
    }
  }

  // Moving the start keeps the event the same length
  changeStart = (value: string) => {
    const { start, end } = this.state;
    const length = fromLocalInput(end) - fromLocalInput(start);
    const newStart = fromLocalInput(value);
    const newEnd = Number.isFinite(length) && length > 0 && Number.isFinite(newStart)
      ? toLocalInput(newStart + length)
      : end;
    this.setState({ start: value, end: newEnd });
  }

  save = () => {
    const { event, notify, onSaved } = this.props;
    if (!event) return;
    const { title, description, location, category, start, end, capacity } = this.state;
    const payload = {
      title,
      description,
      location,
      category,
      start: fromLocalInput(start),
      end: fromLocalInput(end),
      capacity: capacity ? parseInt(capacity, 10) : 0
    };

    this.setState({ saving: true });
    const request = event.id
      ? EventsAPI.updateEvent(event.id, payload)
      : EventsAPI.createEvent(payload);

    request
    .then(() => onSaved(event.id ? 'Event updated.' : 'Event created.'))
    .catch((error) => {
      this.setState({ saving: false });
      notify(error);
    });
  }

  render() {
    const { event, categories, onClose } = this.props;
    const { title, description, location, category, start, end, capacity, saving } = this.state;
    const valid = title.trim() && start && end && fromLocalInput(end) > fromLocalInput(start);

    return (
      <Dialog
        title={event && event.id ? 'Edit event' : 'New event'}
        open={Boolean(event)}
        onRequestClose={onClose}
        autoScrollBodyContent
        actions={[
          <FlatButton label="Cancel" onClick={onClose} />,
          <FlatButton label="Save" primary disabled={!valid || saving} onClick={this.save} />
        ]}
      >
        <TextField
          floatingLabelText="Title"
          value={title}
          onChange={(e, value) => this.setState({ title: value })}
          fullWidth
        />
        <SelectField
          floatingLabelText="Type"
          value={category}
          onChange={(e, i, value) => this.setState({ category: value })}
          fullWidth
        >
          {(categories.length ? categories : ['chapter', 'social', 'professional', 'service', 'brotherhood', 'other'])
            .map((c) => <MenuItem key={c} value={c} primaryText={categoryLabel(c)} />)}
        </SelectField>
        <TextField
          floatingLabelText="Location"
          value={location}
          onChange={(e, value) => this.setState({ location: value })}
          fullWidth
        />
        <div className="event-form-row">
          <TextField
            floatingLabelText="Starts"
            floatingLabelFixed
            type="datetime-local"
            value={start}
            onChange={(e, value) => this.changeStart(value)}
            fullWidth
          />
          <TextField
            floatingLabelText="Ends"
            floatingLabelFixed
            type="datetime-local"
            value={end}
            errorText={start && end && fromLocalInput(end) <= fromLocalInput(start) ? 'Must be after the start' : ''}
            onChange={(e, value) => this.setState({ end: value })}
            fullWidth
          />
        </div>
        <TextField
          floatingLabelText="Spots (leave empty for no limit)"
          type="number"
          min="0"
          value={capacity}
          onChange={(e, value) => this.setState({ capacity: value })}
          fullWidth
        />
        <TextField
          floatingLabelText="Details"
          multiLine
          rows={2}
          value={description}
          onChange={(e, value) => this.setState({ description: value })}
          fullWidth
        />
      </Dialog>
    );
  }
}
