// @flow

import DuesAPI from 'api/DuesAPI';
import { formatMoney } from 'helpers/auth';
import { methodLabel, Loading } from './shared';

import React, { PureComponent } from 'react';
import FlatButton from 'material-ui/FlatButton';

type Props = {
  notify: (string | Error) => void
};

type State = {
  loading: boolean,
  payments: Array<Object>,
  working: ?string
};

export class ReviewPayments extends PureComponent<Props, State> {
  state = { loading: true, payments: [], working: null };

  componentDidMount() {
    this.load();
  }

  load = () => {
    DuesAPI.getPendingPayments()
    .then((res) => this.setState({ payments: res.data, loading: false }))
    .catch((error) => {
      this.setState({ loading: false });
      this.props.notify(error);
    });
  }

  review = (payment: Object, decision: 'confirmed' | 'rejected') => {
    this.setState({ working: payment.id });
    DuesAPI.reviewPayment(payment.id, decision)
    .then(() => {
      this.setState({
        working: null,
        payments: this.state.payments.filter((p) => p.id !== payment.id)
      });
      this.props.notify(decision === 'confirmed'
        ? `Confirmed ${formatMoney(payment.amount)} from ${payment.name}.`
        : `Rejected ${payment.name}'s payment report.`);
    })
    .catch((error) => {
      this.setState({ working: null });
      this.props.notify(error);
    });
  }

  render() {
    const { loading, payments, working } = this.state;
    if (loading) return <Loading />;

    return (
      <div className="dues-content">
        <p className="dues-dialog-help">
          Check each one against Venmo, Zelle or your cash log before confirming.
          Only confirmed payments count toward a member's balance.
        </p>
        {payments.length === 0 && <p className="dues-empty">Nothing to review.</p>}
        {payments.map((p) => (
          <div className="dues-card" key={p.id}>
            <div className="dues-card-top">
              <div>
                <div className="dues-card-title">{p.name}</div>
                <div className="dues-card-sub">
                  {p.duesTitle} · {methodLabel(p.method)} · {new Date(p.createdAt).toLocaleDateString()}
                </div>
              </div>
              <span className="dues-percent">{formatMoney(p.amount)}</span>
            </div>
            {p.note && <p className="dues-card-description">"{p.note}"</p>}
            <div className="dues-review-actions">
              <FlatButton label="Reject" disabled={working === p.id} onClick={() => this.review(p, 'rejected')} />
              <FlatButton label="Confirm" primary disabled={working === p.id} onClick={() => this.review(p, 'confirmed')} />
            </div>
          </div>
        ))}
      </div>
    );
  }
}
