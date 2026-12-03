-- Records with no fee and no payment, and no manual status, were marked Paid. They are now No fee allocated.
UPDATE "FeeRecord" SET status = 'NOT_ALLOCATED' WHERE "totalDue" = 0 AND paid = 0 AND "statusOverride" IS NULL;
