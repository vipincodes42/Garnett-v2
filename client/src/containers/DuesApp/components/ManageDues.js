// @flow

import DuesAPI from 'api/DuesAPI';
import { formatMoney } from 'helpers/auth';
import {
  PAYMENT_METHODS,
  MEMBER_GROUPS,
  StatusChip,
  formatDueDate,
  centsToDollars,
  Loading
} from './shared';

import React, { PureComponent } from 'react';
import Dialog from 'material-ui/Dialog';
import FlatButton from 'material-ui/FlatButton';
import RaisedButton from 'material-ui/RaisedButton';
import TextField from 'material-ui/TextField';
import SelectField from 'material-ui/SelectField';
import MenuItem from 'material-ui/MenuItem';
import Checkbox from 'material-ui/Checkbox';

type Props = {
  notify: (string | Error) => void
};

const EMPTY_FORM = {
  id: null,
  title: '',
  description: '',
  amount: '',
  dueDate: '',
  statuses: ['active']
};

type State = {
  loading: boolean,
  dues: Array<Object>,
  form: ?Object,
  selected: ?Object,
  roster: Array<Object>,
  rosterFilter: string,
  recording: ?Object,
  payment: { amount: string, method: string, note: string },
  settingsOpen: boolean,
  venmoHandle: string,
  zelleContact: string,
  confirmDelete: boolean,
  busy: boolean
};

export class ManageDues extends PureComponent<Props, State> {
  state = {
    loading: true,
    dues: [],
    form: null,
    selected: null,
    roster: [],
    rosterFilter: 'all',
    recording: null,
    payment: { amount: '', method: 'cash', note: '' },
    settingsOpen: false,
    venmoHandle: '',
    zelleContact: '',
    confirmDelete: false,
    busy: false
  };

  componentDidMount() {
    this.loadDues();
    DuesAPI.getMyDues()
    .then((res) => {
      const { venmoHandle = '', zelleContact = '' } = res.data.settings || {};
      this.setState({ venmoHandle, zelleContact });
    })
    .catch(() => {});
  }

  loadDues = () => {
    DuesAPI.getAllDues()
    .then((res) => this.setState({ dues: res.data.dues, loading: false }))
    .catch((error) => {
      this.setState({ loading: false });
      this.props.notify(error);
    });
  }

  openRoster = (dues: Object) => {
    this.setState({ selected: dues, roster: [], rosterFilter: 'all' });
    this.loadRoster(dues.id);
  }

  loadRoster = (duesId: string) => {
    DuesAPI.getRoster(duesId)
    .then((res) => this.setState({ roster: res.data.roster, selected: Object.assign({}, this.state.selected, res.data.dues) }))
    .catch(this.props.notify);
  }

  closeRoster = () => {
    this.setState({ selected: null });
    this.loadDues();
  }

  // --- create / edit
  openCreate = () => this.setState({ form: Object.assign({}, EMPTY_FORM) });

  openEdit = () => {
    const { selected } = this.state;
    if (!selected) return;
    this.setState({
      form: {
        id: selected.id,
        title: selected.title,
        description: selected.description,
        amount: centsToDollars(selected.amount),
        dueDate: selected.dueDate,
        statuses: []
      }
    });
  }

  updateForm = (changes: Object) => this.setState({ form: Object.assign({}, this.state.form, changes) });

  toggleGroup = (group: string) => {
    const { form } = this.state;
    if (!form) return;
    const statuses = form.statuses.includes(group)
      ? form.statuses.filter((s) => s !== group)
      : form.statuses.concat(group);
    this.updateForm({ statuses });
  }

  saveForm = () => {
    const { form } = this.state;
    if (!form) return;
    const { id, title, description, amount, dueDate, statuses } = form;

    this.setState({ busy: true });
    const request = id
      ? DuesAPI.updateDues(id, { title, description, amount, dueDate })
      : DuesAPI.createDues({ title, description, amount, dueDate, statuses });

    request
    .then((res) => {
      this.setState({ form: null, busy: false });
      this.props.notify(id
        ? 'Dues updated.'
        : `Dues created for ${res.data.memberCount} members.`);
      this.loadDues();
      if (id) this.loadRoster(id);
    })
    .catch((error) => {
      this.setState({ busy: false });
      this.props.notify(error);
    });
  }

  deleteSelected = () => {
    const { selected } = this.state;
    if (!selected) return;
    DuesAPI.deleteDues(selected.id)
    .then(() => {
      this.setState({ confirmDelete: false, selected: null });
      this.props.notify('Dues deleted.');
      this.loadDues();
    })
    .catch((error) => {
      this.setState({ confirmDelete: false });
      this.props.notify(error);
    });
  }

  // --- per member
  toggleWaiver = (member: Object) => {
    const { selected } = this.state;
    if (!selected) return;
    DuesAPI.setWaiver(selected.id, member.displayName, !member.waived)
    .then(() => this.loadRoster(selected.id))
    .catch(this.props.notify);
  }

  openRecord = (member: Object) => {
    this.setState({
      recording: member,
      payment: { amount: centsToDollars(member.balance), method: 'cash', note: '' }
    });
  }

  saveRecord = () => {
    const { selected, recording, payment } = this.state;
    if (!selected || !recording) return;
    this.setState({ busy: true });
    DuesAPI.recordPayment(selected.id, recording.displayName, payment.amount, payment.method, payment.note)
    .then(() => {
      this.setState({ recording: null, busy: false });
      this.props.notify(`Recorded ${formatMoney(Math.round(Number(payment.amount) * 100))} from ${recording.name}.`);
      this.loadRoster(selected.id);
    })
    .catch((error) => {
      this.setState({ busy: false });
      this.props.notify(error);
    });
  }

  saveSettings = () => {
    const { venmoHandle, zelleContact } = this.state;
    DuesAPI.updateSettings(venmoHandle, zelleContact)
    .then(() => {
      this.setState({ settingsOpen: false });
      this.props.notify('Payment settings saved.');
    })
    .catch(this.props.notify);
  }

  // --- render
  renderSummary(dues: Object) {
    const total = dues.collected + dues.outstanding;
    const percent = total ? Math.round((dues.collected / total) * 100) : 100;

    return (
      <div className="dues-card clickable" key={dues.id} onClick={() => this.openRoster(dues)}>
        <div className="dues-card-top">
          <div>
            <div className="dues-card-title">{dues.title}</div>
            <div className="dues-card-sub">
              {formatMoney(dues.amount)} each · due {formatDueDate(dues.dueDate)} · {dues.memberCount} members
            </div>
          </div>
          <span className="dues-percent">{percent}%</span>
        </div>
        <div className="dues-progress">
          <div className="dues-progress-fill" style={{ width: `${percent}%` }} />
        </div>
        <div className="dues-card-numbers">
          <span>Collected <b>{formatMoney(dues.collected)}</b></span>
          <span>Outstanding <b>{formatMoney(dues.outstanding)}</b></span>
        </div>
        <div className="dues-counts">
          {dues.counts.paid} paid · {dues.counts.partial} partial · {dues.counts.unpaid} unpaid
          {dues.counts.overdue > 0 && <span className="dues-overdue-text"> · {dues.counts.overdue} overdue</span>}
          {dues.counts.waived > 0 && ` · ${dues.counts.waived} waived`}
        </div>
      </div>
    );
  }

  renderRoster() {
    const { selected, roster, rosterFilter } = this.state;
    if (!selected) return null;

    const visible = rosterFilter === 'all'
      ? roster
      : roster.filter((m) => (rosterFilter === 'owes' ? m.balance > 0 : m.status === rosterFilter));

    return (
      <div className="dues-content">
        <div className="dues-roster-header">
          <FlatButton label="← All dues" onClick={this.closeRoster} />
          <div>
            <FlatButton label="Edit" onClick={this.openEdit} />
            <FlatButton label="Delete" secondary onClick={() => this.setState({ confirmDelete: true })} />
          </div>
        </div>
        <div className="dues-card">
          <div className="dues-card-title">{selected.title}</div>
          <div className="dues-card-sub">
            {formatMoney(selected.amount)} each · due {formatDueDate(selected.dueDate)}
          </div>
          {selected.description && <p className="dues-card-description">{selected.description}</p>}
        </div>

        <div className="dues-filters">
          {[['all', 'Everyone'], ['owes', 'Still owe'], ['overdue', 'Overdue'], ['paid', 'Paid'], ['waived', 'Waived']]
            .map(([value, label]) => (
              <span
                key={value}
                className={`garnett-chip ${rosterFilter === value ? 'active' : ''}`}
                onClick={() => this.setState({ rosterFilter: value })}
              >
                {label}
              </span>
            ))}
        </div>

        {roster.length === 0 && <Loading />}
        {visible.map((member) => (
          <div className="dues-member-row" key={member.displayName}>
            <div className="dues-member-info">
              <div className="dues-member-name">{member.name}</div>
              <div className="dues-card-sub">
                Paid {formatMoney(member.paid)}
                {member.balance > 0 && ` · owes ${formatMoney(member.balance)}`}
                {member.pending > 0 && ` · ${formatMoney(member.pending)} pending`}
              </div>
            </div>
            <StatusChip status={member.status} />
            <div className="dues-member-actions">
              {member.balance > 0 && (
                <FlatButton label="Record" primary onClick={() => this.openRecord(member)} />
              )}
              <FlatButton
                label={member.waived ? 'Unwaive' : 'Waive'}
                onClick={() => this.toggleWaiver(member)}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }

  renderFormDialog() {
    const { form, busy } = this.state;
    const isEdit = Boolean(form && form.id);
    const valid = form && form.title.trim() && Number(form.amount) > 0 && form.dueDate &&
      (isEdit || form.statuses.length > 0);

    return (
      <Dialog
        title={isEdit ? 'Edit dues' : 'New dues'}
        open={Boolean(form)}
        onRequestClose={() => this.setState({ form: null })}
        autoScrollBodyContent
        actions={[
          <FlatButton label="Cancel" onClick={() => this.setState({ form: null })} />,
          <FlatButton label={isEdit ? 'Save' : 'Create'} primary disabled={!valid || busy} onClick={this.saveForm} />
        ]}
      >
        {form && (
          <div>
            <TextField
              floatingLabelText="Title (e.g. Fall 2026 dues)"
              value={form.title}
              onChange={(e, title) => this.updateForm({ title })}
              fullWidth
            />
            <TextField
              floatingLabelText="Amount per member ($)"
              type="number"
              min="0"
              step="0.01"
              value={form.amount}
              onChange={(e, amount) => this.updateForm({ amount })}
              fullWidth
            />
            <TextField
              floatingLabelText="Due date"
              floatingLabelFixed
              type="date"
              value={form.dueDate}
              onChange={(e, dueDate) => this.updateForm({ dueDate })}
              fullWidth
            />
            <TextField
              floatingLabelText="Details (optional)"
              multiLine
              value={form.description}
              onChange={(e, description) => this.updateForm({ description })}
              fullWidth
            />
            {!isEdit && (
              <div className="dues-groups">
                <p className="dues-dialog-help">Who owes this?</p>
                {MEMBER_GROUPS.map((g) => (
                  <Checkbox
                    key={g.value}
                    label={g.label}
                    checked={form.statuses.includes(g.value)}
                    onCheck={() => this.toggleGroup(g.value)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </Dialog>
    );
  }

  renderRecordDialog() {
    const { recording, payment, busy } = this.state;
    const set = (changes) => this.setState({ payment: Object.assign({}, payment, changes) });

    return (
      <Dialog
        title={recording ? `Record payment from ${recording.name}` : ''}
        open={Boolean(recording)}
        onRequestClose={() => this.setState({ recording: null })}
        actions={[
          <FlatButton label="Cancel" onClick={() => this.setState({ recording: null })} />,
          <FlatButton label="Record" primary disabled={!(Number(payment.amount) > 0) || busy} onClick={this.saveRecord} />
        ]}
      >
        <TextField
          floatingLabelText="Amount ($)"
          type="number"
          value={payment.amount}
          onChange={(e, amount) => set({ amount })}
          fullWidth
        />
        <SelectField
          floatingLabelText="Paid with"
          value={payment.method}
          onChange={(e, i, method) => set({ method })}
          fullWidth
        >
          {PAYMENT_METHODS.map((m) => <MenuItem key={m.value} value={m.value} primaryText={m.label} />)}
        </SelectField>
        <TextField
          floatingLabelText="Note (optional)"
          value={payment.note}
          onChange={(e, note) => set({ note })}
          fullWidth
        />
      </Dialog>
    );
  }

  renderSettingsDialog() {
    const { settingsOpen, venmoHandle, zelleContact } = this.state;
    return (
      <Dialog
        title="Where members pay"
        open={settingsOpen}
        onRequestClose={() => this.setState({ settingsOpen: false })}
        actions={[
          <FlatButton label="Cancel" onClick={() => this.setState({ settingsOpen: false })} />,
          <FlatButton label="Save" primary onClick={this.saveSettings} />
        ]}
      >
        <TextField
          floatingLabelText="Chapter Venmo username"
          value={venmoHandle}
          onChange={(e, value) => this.setState({ venmoHandle: value })}
          fullWidth
        />
        <TextField
          floatingLabelText="Zelle email or phone"
          value={zelleContact}
          onChange={(e, value) => this.setState({ zelleContact: value })}
          fullWidth
        />
      </Dialog>
    );
  }

  render() {
    const { loading, dues, selected, confirmDelete } = this.state;
    if (loading) return <Loading />;

    return (
      <div className="dues-content">
        {selected ? this.renderRoster() : (
          <div>
            <div className="dues-toolbar">
              <RaisedButton label="New dues" primary onClick={this.openCreate} />
              <FlatButton label="Payment settings" onClick={() => this.setState({ settingsOpen: true })} />
            </div>
            {dues.length === 0
              ? <p className="dues-empty">No dues yet. Create one to start collecting.</p>
              : dues.map((d) => this.renderSummary(d))}
          </div>
        )}
        {this.renderFormDialog()}
        {this.renderRecordDialog()}
        {this.renderSettingsDialog()}
        <Dialog
          title="Delete these dues?"
          open={confirmDelete}
          onRequestClose={() => this.setState({ confirmDelete: false })}
          actions={[
            <FlatButton label="Cancel" onClick={() => this.setState({ confirmDelete: false })} />,
            <FlatButton label="Delete" secondary onClick={this.deleteSelected} />
          ]}
        >
          This also removes any unconfirmed payment reports. Dues with confirmed
          payments can't be deleted.
        </Dialog>
      </div>
    );
  }
}
