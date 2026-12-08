const mongoose = require('mongoose');

const productSchema = new mongoose.Schema(
  {
    // Unique, so two backend pods starting together cannot both add the sample products.
    name: { type: String, required: true, trim: true, maxlength: 100, unique: true },
    price: { type: Number, required: true, min: 0 },
    stock: { type: Number, required: true, min: 0, default: 10 },
  },
  { timestamps: true }
);

const orderSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    total: { type: Number, required: true },
    // pending -> processed (stock taken) | rejected (not enough stock) | failed (Kafka unavailable)
    status: { type: String, enum: ['pending', 'processed', 'rejected', 'failed'], default: 'pending' },
    createdBy: String,
    processedBy: String,
    processedAt: Date,
  },
  { timestamps: true }
);

const Product = mongoose.model('Product', productSchema);
const Order = mongoose.model('Order', orderSchema);

module.exports = { Product, Order };
