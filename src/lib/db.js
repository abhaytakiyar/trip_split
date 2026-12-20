import { firebaseBackendEnabled } from '../firebase';
import * as remote from './firestoreDb';
import * as demo from './demoDb';

const impl = firebaseBackendEnabled ? remote : demo;

export const { uid8, meAsMember } = remote;
export const watchMyTrips = (...a) => impl.watchMyTrips(...a);
export const watchTrip = (...a) => impl.watchTrip(...a);
export const watchExpenses = (...a) => impl.watchExpenses(...a);
export const watchPayments = (...a) => impl.watchPayments(...a);
export const watchTripActivity = (...a) => impl.watchTripActivity(...a);
export const recordPayment = (...a) => impl.recordPayment(...a);
export const recordExpenseSettlement = (...a) => impl.recordExpenseSettlement(...a);
export const reviewPayment = (...a) => impl.reviewPayment(...a);
export const withdrawPayment = (...a) => impl.withdrawPayment(...a);
export const reversePayment = (...a) => impl.reversePayment(...a);
export const createTrip = (...a) => impl.createTrip(...a);
export const updateTrip = (...a) => impl.updateTrip(...a);
export const updateDemoAccountProfile = (...a) => {
  if (firebaseBackendEnabled) throw new Error('Demo profile editing is unavailable');
  return demo.updateDemoAccountProfile(...a);
};
export const updateAccountProfile = (...a) => remote.updateAccountProfile(...a);
export const updateTripProfileOverride = (...a) => firebaseBackendEnabled ? remote.updateTripProfileOverride(...a) : demo.updateDemoTripProfileOverride(...a);
export const deleteTrip = (...a) => impl.deleteTrip(...a);
export const lookupCode = (...a) => impl.lookupCode(...a);
export const ensureInvite = (...a) => firebaseBackendEnabled ? remote.ensureInvite(...a) : Promise.resolve(a[0]);
export const requestJoin = (...a) => remote.requestJoin(...a);
export const watchJoinRequest = (...a) => remote.watchJoinRequest(...a);
export const watchJoinRequests = (...a) => remote.watchJoinRequests(...a);
export const reviewJoinRequest = (...a) => remote.reviewJoinRequest(...a);
export const joinTrip = (...a) => impl.joinTrip(...a);
export const addExpense = (...a) => impl.addExpense(...a);
export const updateExpense = (...a) => impl.updateExpense(...a);
export const deleteExpense = (...a) => impl.deleteExpense(...a);
export const addExpensesBulk = (...a) => impl.addExpensesBulk(...a);
export const changeTripAccess = (...a) => impl.changeTripAccess(...a);
export const reassignGuestTransactions = (...a) => impl.reassignGuestTransactions(...a);
