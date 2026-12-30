import mongoose from 'mongoose';
import { PRODUCT_CATEGORIES, PRODUCT_STATUSES } from '../utils/constants.js';

const productSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      minlength: [2, 'Product name must be at least 2 characters'],
      maxlength: [120, 'Product name must be at most 120 characters'],
    },
    description: {
      type: String,
      required: [true, 'Product description is required'],
      trim: true,
      minlength: [10, 'Description must be at least 10 characters'],
      maxlength: [2000, 'Description must be at most 2000 characters'],
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: {
        values: PRODUCT_CATEGORIES,
        message: 'Invalid product category',
      },
    },
    price: {
      type: Number,
      required: [true, 'Price is required'],
      min: [0, 'Price cannot be negative'],
      max: [1000000, 'Price exceeds maximum allowed value'],
    },
    image: {
      url: {
        type: String,
        required: [true, 'Product image URL is required'],
      },
      publicId: {
        type: String,
        required: [true, 'Product image public ID is required'],
      },
    },
    availableQuantity: {
      type: Number,
      required: [true, 'Available quantity is required'],
      min: [0, 'Available quantity cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Available quantity must be a whole number',
      },
    },
    reservedQuantity: {
      type: Number,
      default: 0,
      min: [0, 'Reserved quantity cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Reserved quantity must be a whole number',
      },
    },
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Seller is required'],
    },
    sellerRoomNumber: {
      type: String,
      required: [true, 'Seller room number is required'],
      trim: true,
      minlength: [1, 'Seller room number is required'],
      maxlength: [40, 'Seller room number must be at most 40 characters'],
    },
    hostelName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [80, 'Hostel name must be at most 80 characters'],
    },
    status: {
      type: String,
      enum: Object.values(PRODUCT_STATUSES),
      default: PRODUCT_STATUSES.ACTIVE,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Indexes for search, filtering, sorting, and seller dashboard lookups
productSchema.index({ title: 'text', description: 'text' });
productSchema.index({ status: 1, availableQuantity: 1, createdAt: -1 });
productSchema.index({ category: 1, status: 1, availableQuantity: 1 });
productSchema.index({ seller: 1, status: 1, createdAt: -1 });
productSchema.index({ price: 1 });
productSchema.index({ createdAt: -1 });

export const Product = mongoose.model('Product', productSchema);
