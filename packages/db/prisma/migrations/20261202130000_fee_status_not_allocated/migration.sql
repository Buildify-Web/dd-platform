-- A fee record can have no fee lines (for example a one-to-one student with no hours yet).
ALTER TYPE "FeeStatus" ADD VALUE 'NOT_ALLOCATED';
