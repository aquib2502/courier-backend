import Order from '../models/orderModel.js'; // Import the Order model
import User from '../models/userModel.js';
import Clubbing from '../models/clubbingModel.js';
import Dispute from '../models/disputeModel.js';
import mongoose from 'mongoose';
import { UnitedCallShipmentAPI } from '../utils/UnitedShipmentService.js';
import Transaction from '../models/transactionModel.js';
import { ShipGlobalShipmentCallApi } from '../utils/SGSShipementService.js';
import axios from 'axios';
import { bookDraftOrderService, createOrderService, generateSerialNumber } from '../services/orderService.js';


const generateMerchantOrderId = () => {
  const timestamp = Date.now(); // milliseconds since epoch
  const randomPart = Math.floor(Math.random() * 1000); // 0-999
  // Format: TET + timestamp + 3-digit random number
  return `TET${timestamp}${String(randomPart).padStart(3, "0")}`;
};



// const createOrder = async (req, res) => {
// //#region - createOrder
//   try {
//     console.log("Request Body:", req.body);

//     const { user, totalAmount, shippingPartner, ...orderData } = req.body;

//     if (!user) {
//       return res.status(400).json({ success: false, message: "User ID is required" });
//     }

//     const userDoc = await User.findById(user);
//     if (!userDoc) {
//       return res.status(404).json({ success: false, message: "User not found" });
//     }

//     if (userDoc.kycStatus !== "approved") {
//       return res.status(400).json({ success: false, message: "User KYC is not approved" });
//     }

//     // =====================================================
//     // 1️⃣ VALIDATE WALLET & CREDIT BEFORE ANY ORDER CREATION
//     // =====================================================
//     const availableWallet = userDoc.walletBalance;
//     const availableCredit = userDoc.hasCredit ? userDoc.creditLimit - userDoc.usedCredit : 0;
//     const totalAvailable = availableWallet + availableCredit;

//     if (totalAvailable < totalAmount) {
//       return res.status(400).json({
//         success: false,
//         message: "Insufficient wallet balance or credit limit",
//       });
//     }

//     // Deduct wallet first → then credit
//     let remainingAmount = totalAmount;

//     if (availableWallet >= remainingAmount) {
//       userDoc.walletBalance -= remainingAmount;
//       remainingAmount = 0;
//     } else {
//       remainingAmount -= availableWallet;
//       userDoc.walletBalance = 0;
//     }

//     if (remainingAmount > 0) {
//       userDoc.usedCredit = (userDoc.usedCredit || 0) + remainingAmount;
//     }

//     await userDoc.save(); // Save deducted balance FIRST

//     // =====================================================
//     // 2️⃣ CREATE ORDER
//     // =====================================================
//     const serialNumber = await generateSerialNumber();

//     const newOrder = new Order({
//       ...orderData,
//       user,
//       totalAmount,
//       invoiceNo: serialNumber,
//       shippingPartner: {
//         name: shippingPartner.name,
//         type: shippingPartner.type,
//       },
//     });

//     // =====================================================
//     // 3️⃣ PREPARE SHIPMENT DETAILS STRUCTURE
//     // =====================================================
//     let shipmentDetails = {
//       trackingNumber: null,
//       awbNumber: null,
//       pdf: null,
//       weight: null,
//       service: null,
//       thirdPartyService: null,
//     };

//     // =====================================================
//     // 4️⃣ DETERMINE SHIPPING PARTNER
//     // =====================================================

//     if (shippingPartner.name.includes("QuickExpress")) {
//       // No API call
//       console.log("QuickExpress detected — skipping shipment API call.");
//     } 
//     else if (shippingPartner.name.includes("Self") || shippingPartner.name.includes("Basic")) {
//       // UNITED API
//       const shipmentData = await UnitedCallShipmentAPI(newOrder);
//       console.log("United API Response:", shipmentData);

//    if (shipmentData.status !== "success") {
//   throw new Error(shipmentData.message || "Shipment failed");
// }

// shipmentDetails = {
//   trackingNumber: shipmentData.trackingNo,
//   awbNumber: shipmentData.awb,
//   pdf: shipmentData.labelPDF,
//   weight: shipmentData.weight,
//   service: shipmentData.service,
//   thirdPartyService: shipmentData.thirdParty,
// };

//     } 
//     else {
//       // SHIPGLOBAL API
//       shipmentDetails = await ShipGlobalShipmentCallApi(newOrder);

//       if (shipmentDetails.status === "failed") {
//         const errorsArray = Array.isArray(shipmentDetails.errors)
//           ? shipmentDetails.errors
//           : shipmentDetails.description && Array.isArray(shipmentDetails.description)
//           ? shipmentDetails.description
//           : null;

//         return res.status(400).json({
//           success: false,
//           message: errorsArray
//             ? errorsArray.join(", ")
//             : shipmentDetails.description || "Shipment failed",
//           errors: errorsArray,
//         });
//       }
//     }

//     // =====================================================
//     // 5️⃣ SAVE ORDER WITH SHIPMENT DETAILS
//     // =====================================================
//     newOrder.shipmentDetails = shipmentDetails;
//     newOrder.lastMileAWB = shipmentDetails.awbNumber;

//     await newOrder.save();

//     // =====================================================
//     // 6️⃣ CREATE TRANSACTION RECORD
//     // =====================================================
//     const merchantOrderId = await generateMerchantOrderId();

//     const paymentMethod =
//       availableWallet >= totalAmount ? "Wallet" : "Credit";

//     const transaction = new Transaction({
//       user: userDoc._id,
//       amount: totalAmount,
//       status: "COMPLETED",
//       type: "order-booking",
//       paymentMethod,
//       merchantOrderId,
//     });

//     await transaction.save();

//     // =====================================================
//     // 7️⃣ SEND RESPONSE TO USER
//     // =====================================================
//     res.status(201).json({
//       success: true,
//       message: "Order created successfully!",
//       data: newOrder,
//       walletBalance: userDoc.walletBalance,
//       usedCredit: userDoc.usedCredit,
//     });

//     // =====================================================
//     // 8️⃣ BACKGROUND TASK — TRACKING UPDATE
//     // =====================================================
//     (async () => {
//       try {
//         const partnerName = newOrder.shippingPartner?.name || "";

//         if (partnerName.includes("Self") || partnerName.includes("QuickExpress")) {
//           console.log(`Skipping tracking update for ${partnerName}`);
//           return;
//         }

//         console.log(`⏳ Waiting 30s before tracking update...`);

//         await new Promise((resolve) => setTimeout(resolve, 30000));

//         const headers = {
//           "Content-Type": "application/json",
//           Accept: "application/json",
//           Authorization: "Basic " + btoa(`${process.env.SG_USERNAME}:${process.env.SG_PASSWORD}`),
//         };

//         const trackingRes = await axios.post(
//           "https://app.shipglobal.in/apiv1/tools/tracking",
//           { tracking: newOrder.shipmentDetails.trackingNo2 },
//           { headers, validateStatus: () => true }
//         );

//         console.log("📦 Tracking recheck response:", trackingRes.data);

//         const updatedAwb = trackingRes?.data?.data?.awbInfo?.partner_lastmile_awb;

//         if (updatedAwb) {
//           await Order.findByIdAndUpdate(
//             newOrder._id,
//             {
//               $set: {
//                 "shipmentDetails.trackingNumber": updatedAwb,
//               },
//             },
//             { new: true }
//           );

//           console.log(`✅ Updated trackingNumber to ${updatedAwb}`);
//         } else {
//           console.log(`⚠️ partner_lastmile_awb still missing after 30s`);
//         }
//       } catch (err) {
//         console.error("❌ Background tracking update failed:", err.message);
//       }
//     })();

//   } catch (error) {
//    console.error("Error creating order:", error.message);

// return res.status(400).json({
//   success: false,
//   message: error.message || "Shipment failed",
// });

//   }
// };
//#endregion

const createOrder = async (req, res) => {
  try {
    console.log("Request Body:", req.body);

    const result = await createOrderService(req.body);

    return res.status(result.statusCode).json({
      success: result.success,
      message: result.message,
      data: result.data,
      walletBalance: result.walletBalance,
      usedCredit: result.usedCredit,
    });
  } catch (error) {
    console.error("Error creating order:", error.message);

    return res.status(400).json({
      success: false,
      message: error.message || "Shipment failed",
      errors: error.errors || undefined,
    });
  }
};

export const bookDraftOrder = async (
  req,
  res
) => {
  try {
    const { id } = req.params;

    const result =
      await bookDraftOrderService(id);

    return res.status(200).json(result);
  } catch (error) {
    console.error(
      "Error booking draft:",
      error
    );

    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};


const updateOrderStatus = async (req, res) => {
try {
  const { orderId } = req.params;
  const { orderStatus, manifestStatus, receivedAt } = req.body;

  const updatedOrder = await Order.findByIdAndUpdate(
    orderId, 
    { orderStatus, manifestStatus, receivedAt }, 
    { new: true }
  );

  if (!updatedOrder) {
    return res.status(404).json({ 
      success: false, 
      message: 'Order not found' 
    });
  }

  res.status(200).json({
    success: true,
    message: 'Order status updated successfully',
    data: updatedOrder
  });
} catch (error) {
  console.error('Error updating order status:', error);
  res.status(500).json({
    success: false,
    message: 'Something went wrong, please try again later.'
  });

}
}


// Helper function to build MongoDB order query from request query parameters
const buildOrderQuery = (queryParams) => {
  const { date, startDate, endDate, status, paymentStatus, search } = queryParams;
  const query = {};

  // 1. Date Filtering
  if (date || startDate || endDate) {
    const now = new Date();
    let start, end;

    if (date === 'today') {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    } else if (date === 'yesterday') {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      start = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 0, 0, 0, 0);
      end = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 23, 59, 59, 999);
    } else if (date === 'week') {
      start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      end = new Date();
    } else if (date === 'month') {
      start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      end = new Date();
    } else if (startDate || endDate) {
      if (startDate) {
        const s = new Date(startDate);
        if (!isNaN(s.getTime())) {
          start = new Date(s.getFullYear(), s.getMonth(), s.getDate(), 0, 0, 0, 0);
        }
      }
      if (endDate) {
        const e = new Date(endDate);
        if (!isNaN(e.getTime())) {
          end = new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59, 59, 999);
        }
      }
      if (startDate && !endDate && start) {
        end = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59, 59, 999);
      }
    } else if (date && date !== 'all') {
      const d = new Date(date);
      if (!isNaN(d.getTime())) {
        start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
        end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
      }
    }

    if (start || end) {
      query.createdAt = {};
      if (start) query.createdAt.$gte = start;
      if (end) query.createdAt.$lte = end;
    }
  }

  // 2. Order Status Filtering
  if (status && status !== 'all') {
    query.orderStatus = new RegExp(`^${status}$`, 'i');
  }

  // 3. Payment Status Filtering
  if (paymentStatus && paymentStatus !== 'all') {
    query.paymentStatus = new RegExp(paymentStatus, 'i');
  }

  // 4. Search Query Filtering (Case-insensitive for Customer Name, City, Country, State, Mobile, AWB, etc.)
  if (search && search.trim()) {
    const rawSearch = search.trim();
    const escapedSearch = rawSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escapedSearch, 'i');

    query.$or = [
      { invoiceNo: regex },
      { firstName: regex },
      { lastName: regex },
      { mobile: regex },
      { email: regex },
      { city: regex },
      { state: regex },
      { country: regex },
      { pincode: regex },
      { pickupAddress: regex },
      { address1: regex },
      { address2: regex },
      { invoiceName: regex },
      { lastMileAWB: regex },
      { 'shipmentDetails.trackingNumber': regex },
      { 'shipmentDetails.awbNumber': regex },
      { 'productItems.productName': regex },
      {
        $expr: {
          $regexMatch: {
            input: {
              $concat: [
                { $ifNull: ['$firstName', ''] },
                ' ',
                { $ifNull: ['$lastName', ''] }
              ]
            },
            regex: escapedSearch,
            options: 'i'
          }
        }
      }
    ];
  }

  return query;
};

// Attach the club name (if any) to each order
const withClubInfo = async (orders) => {
  const clubbings = await Clubbing.find({ clubbedOrders: { $in: orders.map((o) => o._id) } })
    .select('clubName clubbedOrders')
    .lean();

  const orderClubMap = {};
  for (const club of clubbings) {
    for (const oid of club.clubbedOrders) {
      orderClubMap[oid.toString()] = club.clubName;
    }
  }

  return orders.map((order) => {
    const clubName = orderClubMap[order._id.toString()] || null;
    return { ...order, clubInfo: { clubbed: Boolean(clubName), clubName } };
  });
};

// Count orders per status in the database instead of loading them all
const countByStatus = async (query) => {
  const groups = await Order.aggregate([
    { $match: query },
    { $group: { _id: '$orderStatus', count: { $sum: 1 } } },
  ]);

  const statusCounts = {};
  let total = 0;
  for (const group of groups) {
    statusCounts[group._id] = group.count;
    total += group.count;
  }
  return { total, statusCounts };
};

// Without `limit` every matching order is returned (used by export and scanning).
// With `page` and `limit` only that page is returned, plus totals for all matches.
const listOrders = async (queryParams) => {
  const query = buildOrderQuery(queryParams);
  const limit = Math.min(Math.max(parseInt(queryParams.limit, 10) || 0, 0), 500);
  const page = Math.max(parseInt(queryParams.page, 10) || 1, 1);

  let find = Order.find(query)
    .populate('user', 'fullname mobile')
    .populate('manifest', 'manifestId status')
    .sort({ createdAt: -1, _id: -1 })
    .lean();

  if (!limit) {
    const data = await withClubInfo(await find);
    return { data, totalCount: data.length };
  }

  find = find.skip((page - 1) * limit).limit(limit);
  const [orders, { total, statusCounts }] = await Promise.all([find, countByStatus(query)]);

  return { data: await withClubInfo(orders), totalCount: total, statusCounts, page, limit };
};

const getTotalOrderCount = async (req, res) => {
  try {
    res.status(200).json({ success: true, ...(await listOrders(req.query)) });
  } catch (error) {
    console.error('Error getting total order count:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get order count',
    });
  }
};

const getAllOrders = async (req, res) => {
  try {
    res.status(200).json({ success: true, ...(await listOrders(req.query)) });
  } catch (error) {
    console.error('Error retrieving orders:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve orders',
    });
  }
};

const getOrderStats = async (req, res) => {
  try {
    res.status(200).json({ success: true, ...(await countByStatus(buildOrderQuery(req.query))) });
  } catch (error) {
    console.error('Error getting order stats:', error);
    res.status(500).json({ success: false, message: 'Failed to get order stats' });
  }
};

const clubOrders = async (req, res) => {
  try {
    const { userIds, orderIds, clubName } = req.body;

    // Validate input
    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ success: false, message: 'userIds must be a non-empty array' });
    }
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({ success: false, message: 'orderIds must be a non-empty array' });
    }

    // =====================================================
    // CHECK: Are any of these orders already clubbed?
    // =====================================================
    const existingClubbings = await Clubbing.find({
      clubbedOrders: { $in: orderIds },
    }).select('clubName clubbedOrders');

    if (existingClubbings.length > 0) {
      const conflicts = [];
      for (const club of existingClubbings) {
        for (const oid of club.clubbedOrders) {
          if (orderIds.map(String).includes(oid.toString())) {
            conflicts.push({ orderId: oid.toString(), clubName: club.clubName });
          }
        }
      }

      const conflictOrderIds = conflicts.map((c) => c.orderId);
      const conflictOrders = await Order.find({ _id: { $in: conflictOrderIds } }).select('invoiceNo');
      const invoiceMap = {};
      for (const o of conflictOrders) invoiceMap[o._id.toString()] = o.invoiceNo;

      const conflictMessages = conflicts.map(
        (c) => `${invoiceMap[c.orderId] || c.orderId} is already clubbed in "${c.clubName}"`
      );

      return res.status(400).json({
        success: false,
        message: `Some orders are already clubbed: ${conflictMessages.join('; ')}`,
        conflicts,
      });
    }

    // Fetch users with fullname and email
    const users = await User.find({ _id: { $in: userIds } }, 'fullname email');
    if (users.length !== userIds.length) {
      return res.status(404).json({ success: false, message: 'One or more users not found' });
    }

    // Verify orders exist
    const orders = await Order.find({ _id: { $in: orderIds } });
    if (orders.length !== orderIds.length) {
      return res.status(404).json({ success: false, message: 'One or more orders not found' });
    }

    // Create clubbing entry
    const clubbing = new Clubbing({
      clubName,
      userIds,
      usernames: users.map(u => u.fullname).join(', '),
      useremails: users.map(u => u.email).join(', '),
      clubbedOrders: orderIds,
    });

    await clubbing.save();

    // =====================================================
    // MERGED INWARD SCANNING: Mark all clubbed orders as inward scanned
    // =====================================================
    await Order.updateMany(
      { _id: { $in: orderIds } },
      { 
        $set: { 
          receivedAt: new Date(),
          manifestStatus: 'dispatched'
        } 
      }
    );

    res.status(201).json({
      success: true,
      message: 'Orders clubbed and inward-scanned successfully',
      data: {
        id: clubbing._id,
        users,
        clubbedOrders: clubbing.clubbedOrders,
        clubbedAt: clubbing.clubbedAt,
        inwardScanned: true
      }
    });
  } catch (error) {
    console.error('Error clubbing orders:', error.message);
    res.status(500).json({ success: false, message: 'Failed to club orders' });
  }
};

const getDisputedOrders = async (req, res) => {
  try {
    // Extract userId from auth middleware
    const userId = req.user?._id || req.user?.userId;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "User ID is required",
      });
    }

    // Validate MongoDB ObjectId
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID format",
      });
    }

    // Fetch disputes where the logged-in user is the client
    const disputes = await Dispute.find({ clientId: userId }).populate('orderIds', 'firstName lastName invoiceNo' );

    if (!disputes.length) {
      return res.status(200).json({
        success: true,
        message: "No disputes found for this user",
        disputes: [],
      });
    }

    return res.status(200).json({
      success: true,
      message: "Disputes fetched successfully",
      disputes,
    });
  } catch (error) {
    console.error("Error fetching disputes:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};



const updateDisputeStatus = async (req, res) => {
  try {
    const { id } = req.params; // disputeId from URL
    const { action, reason } = req.body; 
    // `action` can be "approve" or "reject"

    // Validate disputeId
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid dispute ID format",
      });
    }

    // Validate action
    if (!["approve", "reject"].includes(action)) {
      return res.status(400).json({
        success: false,
        message: "Action must be either 'approve' or 'reject'",
      });
    }

    // Find dispute and populate orderIds
    const dispute = await Dispute.findById(id).populate("orderIds");
    if (!dispute) {
      return res.status(404).json({
        success: false,
        message: "Dispute not found",
      });
    }

    // Ensure associated orders exist
    const orders = await Order.find({ _id: { $in: dispute.orderIds } });
    if (!orders || orders.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Associated orders not found",
      });
    }

    if (action === "approve") {
      // Update all orders in the dispute
      await Order.updateMany(
        { _id: { $in: dispute.orderIds } },
        { 
          $set: { 
            orderStatus: "Shipped",
            manifestStatus: "dispatched"
          } 
        }
      );

      // Update dispute
      dispute.status = "resolved";
      dispute.clientResponse = "accepted";
      dispute.adminNotes = "Dispute approved by admin";
      await dispute.save();

      return res.status(200).json({
        success: true,
        message: "Dispute approved and orders updated successfully",
      });
    }

    if (action === "reject") {
      if (!reason || reason.trim() === "") {
        return res.status(400).json({
          success: false,
          message: "Rejection reason required",
        });
      }

      // Update orders as needed (keeping them in disputed status)
      await Order.updateMany(
        { _id: { $in: dispute.orderIds } },
        { $set: { orderStatus: "Disputed" } } 
      );

      // Update dispute
      dispute.status = "escalated";
      dispute.clientResponse = "rejected";
      dispute.adminNotes = reason;
      await dispute.save();

      return res.status(200).json({
        success: true,
        message: "Dispute rejected and orders updated successfully",
      });
    }
  } catch (error) {
    console.error("Error updating dispute status:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};

const getOrderDetails = async (req, res) => {
  const { orderId } = req.params;

  try {
    // Fetch only selected fields from the Order collection
    const order = await Order.findById(orderId).select(
      'firstName lastName pickupAddress address1 address2 state country pincode invoiceName totalAmount shipmentType shippingPartner weight length width height invoiceNo invoiceCurrency invoiceDate productItems'
    );

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
      });
    }

    // Return only the selected order fields
    return res.status(200).json({
      success: true,
      data: order,
    });

  } catch (error) {
    console.error('Error fetching order details:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error while fetching order details',
      error: error.message,
    });
  }
};


export { createOrder, updateOrderStatus, updateDisputeStatus, getTotalOrderCount, getAllOrders, clubOrders, getDisputedOrders, getOrderDetails, getOrderStats };