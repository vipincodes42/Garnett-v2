// @flow

import DuesAPI from 'api/DuesAPI';
import { formatMoney } from 'helpers/auth';
import {
  PAYMENT_METHODS,
  StatusChip,
  formatDueDate,
  methodLabel,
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

type Props = {
  notify: (string | Error) => void,
  setTreasurer: (boolean) => void
};

type State = {
  loading: boolean,
  dues: Array<Object>,
  totalOwed: number,
  settings: { venmoHandle?: string, zelleContact?: string },
  paying: ?Object,
  amount: string,
  method: string,
  note: string,
  submitting: boolean
};

export class MyDues extends PureComponent<Props, State> {
  state = {
    loading: true,
    dues: [],
    totalOwed: 0,
    settings: {},
    paying: null,
    amount: '',
    method: 'venmo',
    note: '',
    submitting: false
  };

  componentDidMount() {
    this.load();
  }

  load = () => {
    DuesAPI.getMyDues()
    .then((res) => {
      const { dues, totalOwed, settings, isTreasurer } = res.data;
      this.setState({ dues, totalOwed, settings, loading: false });
      this.props.setTreasurer(isTreasurer);
    })
    .catch((error) => {
      this.setState({ loading: false });
      this.props.notify(error);
    });
  }

  openPay = (dues: Object) => {
    this.setState({
      paying: dues,
      amount: centsToDollars(Math.max(dues.balance - dues.pending, 0) || dues.balance),
      method: this.state.settings.venmoHandle ? 'venmo' : 'zelle',
      note: ''
    });
  }

  closePay = () => this.setState({ paying: null });

  get venmoLink(): ?string {
    const { paying, amount, settings } = this.state;
    if (!paying || !settings.venmoHandle) return null;
    const note = encodeURIComponent(`${paying.title} dues`);
    return `https://venmo.com/${settings.venmoHandle}?txn=pay&amount=${amount}&note=${note}`;
  }

  submitPayment = () => {
    const { paying, amount, method, note } = this.state;
    if (!paying) return;

    this.setState({ submitting: true });
    DuesAPI.reportPayment(paying.id, amount, method, note)
    .then(() => {
      this.setState({ paying: null, submitting: false });
      this.props.notify('Payment sent to the treasurer to confirm.');
      this.load();
    })
    .catch((error) => {
      this.setState({ submitting: false });
      this.props.notify(error);
    });
  }

  withdraw = (paymentId: string) => {
    DuesAPI.withdrawPayment(paymentId)
    .then(() => {
      this.props.notify('Payment report withdrawn.');
      this.load();
    })
    .catch(this.props.notify);
  }

  renderDues(dues: Object) {
    const canPay = dues.balance > 0;
    const pendingPayments = dues.payments.filter((p) => p.status === 'pending');
    const rejected = dues.payments.filter((p) => p.status === 'rejected');

    return (
      <div className="dues-card" key={dues.id}>
        <div className="dues-card-top">
          <div>
            <div className="dues-card-title">{dues.title}</div>
            <div className="dues-card-sub">Due {formatDueDate(dues.dueDate)}</div>
          </div>
          <StatusChip status={dues.status} />
        </div>
        {dues.description && <p className="dues-card-description">{dues.description}</p>}
        <div className="dues-card-numbers">
          <span>Amount <b>{formatMoney(dues.amount)}</b></span>
          <span>Paid <b>{formatMoney(dues.paid)}</b></span>
          <span>Left <b>{formatMoney(dues.balance)}</b></span>
        </div>
        {pendingPayments.map((p) => (
          <div className="dues-pending-row" key={p.id}>
            {formatMoney(p.amount)} by {methodLabel(p.method)} waiting on the treasurer
            <FlatButton label="Withdraw" onClick={() => this.withdraw(p.id)} />
          </div>
        ))}
        {rejected.length > 0 && (
          <div className="dues-rejected-row">
            The treasurer couldn't match {rejected.length === 1 ? 'a payment' : `${rejected.length} payments`} you
            reported. Reach out to them if you think that's a mistake.
          </div>
        )}
        {canPay && (
          <RaisedButton
            className="dues-pay-button"
            label="Pay"
            primary
            onClick={() => this.openPay(dues)}
          />
        )}
      </div>
    );
  }

  renderPayDialog() {
    const { paying, amount, method, note, submitting, settings } = this.state;
    const venmoLink = this.venmoLink;
    const validAmount = Number(amount) > 0;

    const actions = [
      <FlatButton label="Cancel" onClick={this.closePay} />,
      <FlatButton
        label="I've paid"
        primary
        disabled={!validAmount || submitting}
        onClick={this.submitPayment}
      />
    ];

    return (
      <Dialog
        title={paying ? `Pay ${paying.title}` : ''}
        actions={actions}
        open={Boolean(paying)}
        onRequestClose={this.closePay}
        autoScrollBodyContent
      >
        <p className="dues-dialog-help">
          Send the money first, then tell the treasurer here. Your balance
          updates once they confirm it.
        </p>
        <TextField
          floatingLabelText="Amount ($)"
          type="number"
          min="0"
          step="0.01"
          value={amount}
          onChange={(e, value) => this.setState({ amount: value })}
          fullWidth
        />
        <SelectField
          floatingLabelText="Paid with"
          value={method}
          onChange={(e, i, value) => this.setState({ method: value })}
          fullWidth
        >
          {PAYMENT_METHODS.map((m) => (
            <MenuItem key={m.value} value={m.value} primaryText={m.label} />
          ))}
        </SelectField>
        {method === 'venmo' && venmoLink && (
          <a className="dues-venmo-link" href={venmoLink} target="_blank" rel="noopener noreferrer">
            Open Venmo to pay @{settings.venmoHandle}
          </a>
        )}
        {method === 'zelle' && settings.zelleContact && (
          <p className="dues-dialog-help">Send Zelle to <b>{settings.zelleContact}</b>.</p>
        )}
        <TextField
          floatingLabelText="Note for the treasurer (optional)"
          value={note}
          onChange={(e, value) => this.setState({ note: value })}
          fullWidth
        />
      </Dialog>
    );
  }

  render() {
    const { loading, dues, totalOwed } = this.state;
    if (loading) return <Loading />;

    return (
      <div className="dues-content">
        <div className="dues-total">
          <span className="dues-total-label">You owe</span>
          <span className="dues-total-amount">{formatMoney(totalOwed)}</span>
        </div>
        {dues.length === 0
          ? <p className="dues-empty">You don't have any dues right now.</p>
          : dues.map((d) => this.renderDues(d))}
        {this.renderPayDialog()}
      </div>
    );
  }
}
