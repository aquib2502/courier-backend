import express from 'express';
import {
   seedRates,
   createRate,
   getAllRates,
   updateRate,
   deleteRate,
   getAllCountries,
   calculateDomesticRate
 } from '../controllers/rateController.js';
 import adminAuth from '../middlewares/adminAuth.js';
 const router = express.Router();
 
 // Seed initial rates
 router.post('/seed', adminAuth, seedRates);
 
 // Calculate domestic rate
 router.post('/domestic/calculate', calculateDomesticRate);
 
 // CRUD
 router.post('/', adminAuth, createRate);       // Create
router.get('/', getAllRates);  
router.get('/countries', getAllCountries)      // Read
router.put('/:id', adminAuth, updateRate);      // Update
router.delete('/:id', adminAuth, deleteRate);   // Delete

export default router;

