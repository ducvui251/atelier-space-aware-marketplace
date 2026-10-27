-- Shipping now completes an order (there is no "mark as received" step), so orders that were waiting for the buyer's
-- confirmation in the old "shipped" status are completed too. Nothing else changes: their shipments stay as they are.
update commerce.orders set status = 'completed', updated_at = now() where status = 'shipped';
