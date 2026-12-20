import { getMenuByRole, togglePermission, seedRoles } from "../controllers/roleController.js";
import Router from "express";
import adminAuth from "../middlewares/adminAuth.js";

const router = Router();

router.get('/menu', adminAuth, getMenuByRole);       // Fetch menu for current user
router.post('/toggle', adminAuth, togglePermission); // Toggle Operator/PickupStaff permission
router.post('/seed', adminAuth, seedRoles);                          // Seed initial roles


export default router;