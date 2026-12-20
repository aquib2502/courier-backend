import { Router } from "express";
import nodeCron from "node-cron";
const router = Router();    

import { loginAdmin, getUsersWithOrders, editUserKYCStatus,updateOrderStatus, updateUserDetails, getClubbingDetails, updateManifestStatus, addNote, adminRaiseDispute, editOrderAndRaiseDispute, getNote, giveCredit, resetMonthlyCredit, updateCredit, getAllTransactions, getTransactionSummary, inwardScan } from "../controllers/adminController.js";
import Order from "../models/orderModel.js";
import adminAuth from "../middlewares/adminAuth.js";
import authMiddleware from "../middlewares/authMiddleware.js";

router.post("/login", loginAdmin);

// The customer site reads the latest note too, so any logged-in user may fetch it.
router.get('/getNote', authMiddleware, getNote)

// Everything below is for admin staff only.
router.use(adminAuth);

router.get("/users", getUsersWithOrders);

router.get('/clubbing', getClubbingDetails)

router.post('/addnote', addNote)

router.post('/inward-scan', inwardScan)

router.post('/edit-dispute', editOrderAndRaiseDispute)

router.post('/give-credit', giveCredit)

router.put('/update-credit', updateCredit)

router.post('/reset-credit', async (req, res) => {
  try {
    await resetMonthlyCredit();
    res.status(200).json({ success: true, message: 'Credit reset successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Error resetting credit' });
  }
});

router.put('/updateorderstatus/:orderId', updateOrderStatus )

router.get('/getAllTransactions', getAllTransactions)

router.get('/transactions/summary', getTransactionSummary)

router.post('/raise-dispute', adminRaiseDispute)

router.patch('/updateKYC/:userId', editUserKYCStatus) // Route to update KYC status

router.put('/updateuser/:userId', updateUserDetails)

router.put('/updatemanifest/:manifestId', updateManifestStatus) // Route to update user details

nodeCron.schedule('0 0 * * *', () => {
  console.log('Running scheduled monthly credit reset...');
  resetMonthlyCredit();
});

// /api/orders/invoices
router.get("/invoices", async (req, res) => {
  try {
    const orders = await Order.find({}, { firstName: 1, lastName: 1, invoiceNo: 1, user: 1 })
      .populate("manifest", "manifestId") // only manifestId from Manifest
      .populate("user", "_id") // only _id from User
      .lean();

    res.json({ success: true, data: orders });
  } catch (error) {
    console.error("Error fetching invoice list:", error);
    res.status(500).json({ success: false, message: "Server error fetching invoices" });
  }
});


export default router;