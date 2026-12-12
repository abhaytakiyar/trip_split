import { firebaseConfigured } from '../firebase';
import * as remote from './firestoreDb';
import * as demo from './demoDb';

const impl = firebaseConfigured ? remote : demo;

export const { uid8, meAsMember } = remote;
export const watchMyTrips = (...a) => impl.watchMyTrips(...a);
export const watchTrip = (...a) => impl.watchTrip(...a);
export const watchExpenses = (...a) => impl.watchExpenses(...a);
export const createTrip = (...a) => impl.createTrip(...a);
export const updateTrip = (...a) => impl.updateTrip(...a);
export const deleteTrip = (...a) => impl.deleteTrip(...a);
export const lookupCode = (...a) => impl.lookupCode(...a);
export const joinTrip = (...a) => impl.joinTrip(...a);
export const addExpense = (...a) => impl.addExpense(...a);
export const updateExpense = (...a) => impl.updateExpense(...a);
export const deleteExpense = (...a) => impl.deleteExpense(...a);
export const addExpensesBulk = (...a) => impl.addExpensesBulk(...a);
