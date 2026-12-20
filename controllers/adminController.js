import Admin from "../models/adminModel.js";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import User from "../models/userModel.js";
import Order from "../models/orderModel.js";
import Clubbing from "../models/clubbingModel.js";
import Manifest from "../models/manifestModel.js";
import Note from "../models/noteModel.js";
import { raiseDispute } from "./notificationController.js";
import Dispute from "../models/disputeModel.js";
import Transaction from "../models/transactionModel.js";

dotenv.config();

const loginAdmin = async (req, res) => {
  try {
    const { username, password } = req.body;

    // Define roles and their credentials from env
    const roles = [
      {
        role: "SuperAdmin",
        username: process.env.SUPERADMIN_USERNAME,
        password: process.env.SUPERADMIN_PASSWORD,
      },
      {
        role: "Operator",
        username: process.env.OPERATOR_USERNAME,
        password: process.env.OPERATOR_PASSWORD,
      },
      {
        role: "PickUp",
        username: process.env.PICKUP_USERNAME,
        password: process.env.PICKUP_PASSWORD,
      },
      {
        role: "Finance",
        username: process.env.FINANCE_USERNAME,
        password: process.env.FINANCE_PASSWORD,
      },
      {
        role: "DigitalMarketing",
        username: process.env.DM_USERNAME,
        password: process.env.DM_PASSWORD,
      },
    ];

    // Find matching role
    const matchedRole = roles.find(
      (r) => r.username === username && r.password === password
    );

    if (!matchedRole) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const admin = {
      username: matchedRole.username,
      role: matchedRole.role,
    };

    const token = jwt.sign(
      { username: admin.username, role: admin.role },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    return res.status(200).json({ message: "Login successful", admin, token });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

const getUsersWithOrders = async (req, res) => {
  try {
    // Fetch all users without passwords
    const users = await User.find().select("-password");

    // Map users to include order count instead of full orders
    const usersWithOrderCount = await Promise.all(
      users.map(async (user) => {
        const orderCount = await Order.countDocuments({ user: user._id });

        // Convert packageDiscounts Map -> plain object
        let packageDiscounts = user.packageDiscounts;
        if (packageDiscounts instanceof Map) {
          packageDiscounts = Object.fromEntries(packageDiscounts);
        } else if (
          typeof packageDiscounts !== "object" ||
          Array.isArray(packageDiscounts) ||
          !packageDiscounts
        ) {
          packageDiscounts = {};
        }

        return {
          ...user.toObject(),
          packageDiscounts,
          totalOrders: orderCount
        };
      })
    );

    res.status(200).json({
      message: "Users fetched successfully",
      users: usersWithOrderCount,
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch users",
      error: error.message,
    });
  }
};


const editUserKYCStatus = async (req, res) => {
  try {
    const { userId } = req.params;
    const { kycStatus, kycRejectReason } = req.body;

    // Validate kycStatus
    if (!["pending", "approved", "rejected"].includes(kycStatus)) {
      return res.status(400).json({ message: "Invalid KYC status" });
    }

    // If rejected, ensure kycRejectReason is provided
    if (kycStatus === "rejected" && (!kycRejectReason || kycRejectReason.trim() === "")) {
      return res.status(400).json({ message: "KYC reject reason is required when status is rejected" });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    user.kycStatus = kycStatus;

    if (kycStatus === "rejected") {
      user.kycRejectReason = kycRejectReason;
    } else {
      // Clear the reject reason if not rejected
      user.kycRejectReason = undefined;
    }

    await user.save();

    res.status(200).json({ message: "KYC status updated successfully", user });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

const updateUserDetails = async (req, res) => {
  try {
    const { userId } = req.params;
    const updateData = req.body;
    if (!userId) {
      return res.status(400).json({ message: "User ID is required" });
    }
    const updatedUser = await User.findByIdAndUpdate(userId, updateData, {
      new: true,
    }).select("-password -confirmPassword");
    if (!updatedUser) {
      return res.status(404).json({ message: "User not found" });
    }
    res
      .status(200)
      .json({
        message: "User details updated successfully",
        user: updatedUser,
      });
  } catch (error) {
    console.error("Error updating user details:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// Totals across every matching clubbing, not just the page being shown
const getClubbingSummary = async (query) => {
  const [totals] = await Clubbing.aggregate([
    { $match: query },
    { $lookup: { from: Order.collection.name, localField: "clubbedOrders", foreignField: "_id", as: "orders" } },
    { $lookup: { from: User.collection.name, localField: "userIds", foreignField: "_id", as: "users" } },
    {
      $group: {
        _id: null,
        clubbings: { $sum: 1 },
        orders: { $sum: { $size: "$orders" } },
        users: { $sum: { $size: "$users" } },
        value: {
          $sum: {
            $sum: {
              $map: {
                input: "$orders",
                as: "order",
                in: {
                  $sum: {
                    $map: {
                      input: { $ifNull: ["$$order.productItems", []] },
                      as: "item",
                      in: { $multiply: ["$$item.productPrice", "$$item.productQuantity"] },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    { $project: { _id: 0 } },
  ]);
  return totals || { clubbings: 0, orders: 0, users: 0, value: 0 };
};

const getClubbingDetails = async (req, res) => {
  try {
    const { date, startDate, endDate, search } = req.query;
    const query = {};

    // 1. Date Filtering on clubbedAt / createdAt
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
        const dateQuery = {};
        if (start) dateQuery.$gte = start;
        if (end) dateQuery.$lte = end;

        query.$or = [
          { clubbedAt: dateQuery },
          { createdAt: dateQuery }
        ];
      }
    }

    // 2. Search Query Filtering
    if (search && search.trim()) {
      const rawSearch = search.trim();
      const escapedSearch = rawSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escapedSearch, 'i');
      const searchOr = [
        { clubName: regex },
        { usernames: regex },
        { useremails: regex }
      ];

      if (query.$or) {
        query.$and = [
          { $or: query.$or },
          { $or: searchOr }
        ];
        delete query.$or;
      } else {
        query.$or = searchOr;
      }
    }

    // Without `limit` every match is returned (used by export)
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 0, 0), 200);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);

    let find = Clubbing.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .populate("userIds", "fullname email")
      .populate("clubbedOrders")
      .lean();
    if (limit) find = find.skip((page - 1) * limit).limit(limit);

    const [clubbingDetails, summary] = await Promise.all([
      find,
      limit ? getClubbingSummary(query) : null,
    ]);

    res.status(200).json({
      success: true,
      message: "Clubbing details fetched successfully",
      data: clubbingDetails,
      totalCount: summary ? summary.clubbings : clubbingDetails.length,
      ...(summary && { summary }),
    });
  } catch (error) {
    console.error("Error fetching clubbing details:", error);
    res.status(500).json({
      success: false,
      message: "Something went wrong, please try again later.",
    });
  }
};

const updateManifestStatus = async (req, res) => {
  try {
    const { manifestId } = req.params; // e.g., "MTTE000001"
    const { status } = req.body;

    const validStatuses = ["open", "pickup_requested", "closed", "picked_up"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status",
      });
    }

    // ✅ Find by manifestId, not by _id
    const updatedManifest = await Manifest.findOneAndUpdate(
      { manifestId }, // use manifestId as search field
      { status, pickupDate, pickupTime, updatedAt: new Date() },
      { new: true }
    ).populate("orders");

    if (!updatedManifest) {
      return res.status(404).json({
        success: false,
        message: "Manifest not found",
      });
    }

    // If status is "picked_up", update all linked orders
    // if (status === "picked_up") {
    //   await Order.updateMany(
    //     { manifest: updatedManifest._id }, // still use real ObjectId for order linkage
    //     { manifestStatus: "dispatched", orderStatus: "Shipped" }
    //   );
    // }

    res.status(200).json({
      success: true,
      message: "Manifest status updated successfully",
      data: updatedManifest,
    });
  } catch (error) {
    console.error("Error updating manifest status:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update manifest status",
    });
  }
};

const addNote = async (req, res) => {
  try {
    const { title, content } = req.body;
    if (!title || !content) {
      return res.status(400).json({ message: "Title and content are required" });
    }
    const newNote = new Note({ title, content });
    await newNote.save();
    res.status(201).json({ message: "Note added successfully", note: newNote });

  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
    console.log(error);
  }
}

const getNote = async (req, res) => {
  try {
    // Fetch the most recent note
    const note = await Note.findOne().sort({ createdAt: -1 }); // descending order

    if (!note) {
      return res.status(404).json({ message: "No notes found" });
    }

    res.status(200).json({
      message: "Most recent note fetched successfully",
      note
    });
  } catch (error) {
    console.error("Error fetching note:", error);
    res.status(500).json({ message: "Server error" });
  }
};


export const adminRaiseDispute = async (req, res) => {
  try {
    const { orderIds, manifestId, type, description, clientId } = req.body;

    if (!orderIds || !Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one orderId must be provided",
      });
    }

    // Raise notification (your existing logic)
    await raiseDispute({
      orderIds,
      manifestId,
      type,
      description,
      clientId,
    });

    // Create the dispute document
    const dispute = new Dispute({
      orderIds,      // array of orders
      manifestId,
      type,
      description,
      clientId,
      clientResponse: "pending", // default enum value
      status: "open",            // default enum value
    });

    await dispute.save();

    // Update all related orders to "disputed"
    await Order.updateMany(
      { _id: { $in: orderIds } },
      { $set: { orderStatus: "disputed", manifestStatus: "disputed" } }
    );

    // Update the manifest if provided
    if (manifestId) {
      const manifest = await Manifest.findById(manifestId);
      if (manifest) {
        manifest.status = "disputed";
        await manifest.save();
      } else {
        console.log("Manifest not found!");
      }
    }

    res.status(201).json({
      success: true,
      message: "Dispute raised for all orders and client notified",
      dispute,
    });
  } catch (error) {
    console.error("Error in adminRaiseDispute:", error);
    res.status(500).json({
      success: false,
      message: "Failed to raise dispute",
      error: error.message,
    });
  }
};

const giveCredit = async (req, res) => {
  try {
    const { userId, creditLimit } = req.body;

    if (!userId || creditLimit === undefined) {
      return res.status(400).json({ success: false, message: 'User ID and credit limit are required' });
    }

    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Give credit
    user.hasCredit = true;
    user.creditLimit = creditLimit;
    user.usedCredit = 0; // Reset used credit
    user.creditResetDate = new Date(); // Start of the credit period

    await user.save();

    res.status(200).json({
      success: true,
      message: `Credit of ${creditLimit} given to user ${user.name}`,
      data: {
        userId: user._id,
        creditLimit: user.creditLimit,
        usedCredit: user.usedCredit
      }
    });

  } catch (error) {
    console.error('Error giving credit:', error);
    res.status(500).json({ success: false, message: 'Something went wrong' });
  }
};

const updateCredit = async (req, res) => {
  try {
    const { userId, creditLimit } = req.body;

    if (!userId || creditLimit === undefined) {
      return res.status(400).json({
        success: false,
        message: 'User ID and credit limit are required'
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Only update creditLimit, preserve usedCredit
    user.creditLimit = creditLimit;

    // Ensure hasCredit is true
    if (!user.hasCredit) {
      user.hasCredit = true;
    }

    await user.save();

    return res.status(200).json({
      success: true,
      message: `Credit limit updated successfully for ${user.fullname}`,
      data: {
        userId: user._id,
        fullname: user.fullname,
        creditLimit: user.creditLimit,
        usedCredit: user.usedCredit,       // preserved
        creditResetDate: user.creditResetDate,
        hasCredit: user.hasCredit
      }
    });
  } catch (error) {
    console.error('Error updating credit:', error);
    return res.status(500).json({
      success: false,
      message: 'Something went wrong while updating credit'
    });
  }
};

const resetMonthlyCredit = async () => {
  try {
    const now = new Date();

    // Find users with credit
    const usersWithCredit = await User.find({ hasCredit: true });

    for (const user of usersWithCredit) {
      if (!user.creditResetDate) continue;

      // Calculate next reset date (1 month after last reset)
      const nextReset = new Date(user.creditResetDate);
      nextReset.setMonth(nextReset.getMonth() + 1);

      if (now >= nextReset) {
        user.usedCredit = 0;
        user.creditResetDate = now;
        await user.save();
        console.log(`Credit reset for user: ${user.fullname}`);
      }
    }
  } catch (error) {
    console.error('Error resetting monthly credit:', error);
  }
};

// Filters: userId and status. Without `limit` every match is returned (export).
const getAllTransactions = async (req, res) => {
  try {
    const { userId, status } = req.query;
    const query = {};
    if (userId) query.user = userId;
    if (status && status !== 'all') query.status = status;

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 0, 0), 200);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);

    let find = Transaction.find(query).populate('user', 'fullname email mobile').lean();
    if (limit) find = find.sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit);

    const [transactions, totalCount] = await Promise.all([
      find,
      limit ? Transaction.countDocuments(query) : null,
    ]);

    return res.status(200).json({
      success: true,
      message: 'Transactions fetched successfully',
      data: transactions,
      totalCount: totalCount ?? transactions.length,
    });
  } catch (error) {
    console.error('Error fetching transactions:', error);
    return res.status(500).json({
      success: false,
      message: 'Error fetching transactions'
    });
  }
};

// Overall totals plus one row per user, so the screen never loads every transaction
export const getTransactionSummary = async (req, res) => {
  try {
    const { status, search } = req.query;

    const userMatch = {};
    if (search && search.trim()) {
      const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      userMatch.$or = [{ 'user.fullname': regex }, { 'user.email': regex }];
    }

    const [byStatus, users] = await Promise.all([
      Transaction.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 }, amount: { $sum: '$amount' } } },
      ]),
      Transaction.aggregate([
        { $match: status && status !== 'all' ? { status } : {} },
        { $group: { _id: '$user', count: { $sum: 1 }, first: { $min: '$_id' } } },
        { $lookup: { from: User.collection.name, localField: '_id', foreignField: '_id', as: 'user' } },
        { $unwind: '$user' },
        { $match: userMatch },
        { $sort: { first: 1 } },
        { $project: { _id: 0, count: 1, user: { _id: 1, fullname: 1, email: 1, mobile: 1 } } },
      ]),
    ]);

    const counts = Object.fromEntries(byStatus.map((group) => [group._id, group]));
    res.status(200).json({
      success: true,
      summary: {
        total: byStatus.reduce((sum, group) => sum + group.count, 0),
        pending: counts.PENDING?.count || 0,
        completed: counts.COMPLETED?.count || 0,
        refunded: counts.REFUNDED?.count || 0,
        revenue: counts.COMPLETED?.amount || 0,
      },
      users,
    });
  } catch (error) {
    console.error('Error fetching transaction summary:', error);
    res.status(500).json({ success: false, message: 'Error fetching transactions' });
  }
};


const updateOrderStatus = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { status } = req.body;

    const validStatuses = ['Drafts', 'Ready', 'Packed', 'Manifested', 'Shipped', 'Delivered', 'Cancelled', 'Refunded', 'disputed'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order status",
      });
    }
    const updatedOrder = await Order.findByIdAndUpdate(
      orderId,
      { orderStatus: status },
      { new: true }
    );
    if (!updatedOrder) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }
    res.status(200).json({
      success: true,
      message: "Order status updated successfully",
      data: updatedOrder,
    });
  } catch (error) {
    console.error("Error updating order status:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update order status",
    });
  }
};

export const inwardScan = async (req, res) => {
  try {
    const { orders, manifestId, clientId } = req.body;
    /**
     * orders = [
     *   { orderId: "123", disputed: false },
     *   { orderId: "456", disputed: true, type: "weight", description: "Expected 2g, found 3g" },
     * ]
     */

    if (!orders || !Array.isArray(orders) || orders.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one order must be provided",
      });
    }

    // Separate disputed and non-disputed orders
    const disputedOrders = orders.filter((o) => o.disputed);
    const normalOrders = orders.filter((o) => !o.disputed);

    // Handle non-disputed orders → mark as shipped
    if (normalOrders.length > 0) {
      const normalIds = normalOrders.map((o) => o.orderId);

      await Order.updateMany(
        { _id: { $in: normalIds } },
        { $set: { orderStatus: "Shipped", manifestStatus: "dispatched" } } // ✅ match enum
      );

    }

    // Handle disputed orders → raise disputes
    if (disputedOrders.length > 0) {
      for (const disputeOrder of disputedOrders) {
        const { orderId, type, description } = disputeOrder;

        // Raise notification (existing logic)
        await raiseDispute({
          orderIds: [orderId],
          manifestId,
          type,
          description,
          clientId,
        });

        // Create dispute document
        const dispute = new Dispute({
          orderIds: [orderId],
          manifestId,
          type,
          description,
          clientId,
          clientResponse: "pending",
          status: "open",
        });
        await dispute.save();

        // Update the order to disputed
        await Order.findByIdAndUpdate(orderId, {
          $set: { orderStatus: "disputed", manifestStatus: "disputed" },
        });
      }

      // Optionally mark manifest as disputed
      if (manifestId) {
        const manifest = await Manifest.findById(manifestId);
        if (manifest) {
          manifest.status = "disputed";
          await manifest.save();
        }
      }
    }

    res.status(200).json({
      success: true,
      message: "Orders processed successfully",
      summary: {
        shipped: normalOrders.length,
        disputed: disputedOrders.length,
      },
    });
  } catch (error) {
    console.error("Error during inward scan:", error);
    res.status(500).json({
      success: false,
      message: "Server error during inward scan",
      error: error.message,
    });
  }
};





export const editOrderAndRaiseDispute = async (req, res) => {
  try {
    const { orderId, weight, type, description } = req.body;

    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: "Order ID is required",
      });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    // Update weight if provided
    if (weight !== undefined && weight !== null && weight !== "") {
      order.weight = weight.toString();
    }

    const disputeType = type || "weight_discrepancy";
    const disputeDesc = description || `Weight updated to ${weight} kg for order ${order.invoiceNo}`;

    order.orderStatus = "disputed";
    order.manifestStatus = "disputed";
    await order.save();

    const clientId = order.user;
    const manifestId = order.manifest ? order.manifest.toString() : null;

    // Create Dispute document
    const dispute = new Dispute({
      orderIds: [order._id],
      manifestId,
      type: disputeType,
      description: disputeDesc,
      clientId,
      clientResponse: "pending",
      status: "open",
    });
    await dispute.save();

    // Trigger user notification
    try {
      await raiseDispute({
        orderIds: [order._id],
        manifestId,
        type: disputeType,
        description: disputeDesc,
        clientId,
      });
    } catch (notifErr) {
      console.error("Error sending dispute notification:", notifErr);
    }

    res.status(200).json({
      success: true,
      message: "Order weight updated and dispute notification sent to user!",
      data: order,
      dispute,
    });
  } catch (error) {
    console.error("Error in editOrderAndRaiseDispute:", error);
    res.status(500).json({
      success: false,
      message: "Failed to edit order and raise dispute",
      error: error.message,
    });
  }
};

export {
  loginAdmin,
  getUsersWithOrders,
  editUserKYCStatus,
  updateUserDetails,
  getClubbingDetails,
  updateManifestStatus,
  addNote,
  getNote,
  giveCredit,
  resetMonthlyCredit,
  updateCredit,
  getAllTransactions,
  updateOrderStatus
};
