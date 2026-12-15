import { useState } from "react";
import PropTypes from "prop-types";
import { Button, Input, Modal, Popconfirm } from "antd";
import { Check, Trash2, X } from "lucide-react";
import { useDeleteSeriesMutation, useReviewSeriesMutation } from "../../api/seriesApi";
import { useAction } from "../../hooks/useAction";

/** Approve / Reject (optional reason) / Delete for one series. Used by the list and the detail drawer. */
const SeriesReviewActions = ({ series, onDeleted, size = "middle" }) => {
  const [review, reviewState] = useReviewSeriesMutation();
  const [remove, removeState] = useDeleteSeriesMutation();
  const run = useAction();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  const approve = () => run(review({ id: series._id, status: "approved" }), { success: "Series approved" });

  const reject = async () => {
    const res = await run(review({ id: series._id, status: "rejected", reason: reason.trim() }), { success: "Series rejected" });
    if (res) {
      setRejecting(false);
      setReason("");
    }
  };

  const destroy = async () => {
    const res = await run(remove(series._id), { success: "Series deleted" });
    if (res) onDeleted?.();
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {series.status !== "approved" && (
        <Button size={size} type="primary" icon={<Check size={15} />} loading={reviewState.isLoading} onClick={approve}>
          Approve
        </Button>
      )}
      {series.status !== "rejected" && (
        <Button size={size} danger icon={<X size={15} />} onClick={() => setRejecting(true)}>
          Reject
        </Button>
      )}
      <Popconfirm
        title="Delete this series?"
        description="Its sessions are removed. The episodes themselves are not deleted. This can't be undone."
        okText="Delete"
        okButtonProps={{ danger: true }}
        onConfirm={destroy}
        placement="topRight"
      >
        <Button size={size} type="text" danger icon={<Trash2 size={15} />} loading={removeState.isLoading}>
          Delete
        </Button>
      </Popconfirm>

      <Modal
        open={rejecting}
        title="Reject this series?"
        okText="Reject"
        okButtonProps={{ danger: true, loading: reviewState.isLoading }}
        onOk={reject}
        onCancel={() => setRejecting(false)}
        destroyOnClose
        centered
      >
        <p className="mb-3 text-sm text-muted">The creator is notified and can edit and resubmit. Add a reason to help them (optional).</p>
        <Input.TextArea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} showCount rows={4} placeholder="Reason (optional)" />
      </Modal>
    </div>
  );
};

SeriesReviewActions.propTypes = {
  series: PropTypes.object.isRequired,
  onDeleted: PropTypes.func,
  size: PropTypes.string,
};

export default SeriesReviewActions;
