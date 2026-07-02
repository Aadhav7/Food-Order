const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;
let databaseReady = false;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

mongoose.set('bufferCommands', false);

const atlasURI = process.env.MONGO_URI || 'mongodb+srv://Food:Food2025@cluster0.w6n7yfq.mongodb.net/FoodDB?retryWrites=true&w=majority';
const localURI = 'mongodb://127.0.0.1:27017/FoodDB';

async function connectDatabase() {
  try {
    await mongoose.connect(atlasURI, { serverSelectionTimeoutMS: 5000 });
    databaseReady = true;
    console.log('MongoDB connected to FoodDB');
  } catch (atlasError) {
    console.error('Atlas MongoDB connection failed:', atlasError.message);

    try {
      await mongoose.connect(localURI, { serverSelectionTimeoutMS: 3000 });
      databaseReady = true;
      console.log('Local MongoDB connected to FoodDB');
    } catch (localError) {
      databaseReady = false;
      console.error('Local MongoDB connection failed:', localError.message);
      console.error('Set MONGO_URI to a working MongoDB connection string, or start local MongoDB.');
    }
  }
}

function requireDatabase(req, res, next) {
  if (!databaseReady || mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      message: 'Database is not connected. Start MongoDB or set a working MONGO_URI.',
    });
  }
  next();
}

// User schema and model
const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
});

const User = mongoose.model('User', userSchema);

const menuItemSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, default: 'Fresh item from Food IO.', trim: true },
  price: { type: Number, required: true, min: 0 },
  image: { type: String, default: 'photo/removebg.png', trim: true },
  available: { type: Boolean, default: true },
}, { timestamps: true });

const orderSchema = new mongoose.Schema({
  itemName: { type: String, required: true, trim: true },
  price: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 1 },
  address: { type: String, required: true, trim: true },
  payment: { type: String, required: true, trim: true },
  status: {
    type: String,
    enum: ['Pending', 'Preparing', 'Completed', 'Cancelled'],
    default: 'Pending',
  },
}, { timestamps: true });

const MenuItem = mongoose.model('MenuItem', menuItemSchema);
const Order = mongoose.model('Order', orderSchema);

const defaultMenuItems = [
  { name: 'Pizza', description: 'Delicious pizza with various toppings.', price: 2200, image: 'photo/pizza-boom-jamon.jpg' },
  { name: 'Burger', description: 'Classic burger with cheese and fries.', price: 1600, image: 'photo/bruger.png' },
  { name: 'Salad', description: 'Fresh and healthy salad with dressing.', price: 400, image: 'photo/Salad_platter.jpg' },
  { name: 'Pasta', description: 'Delicious pasta with tomato sauce.', price: 550, image: 'photo/Vegetarian-Penne-Arrabiata-Pasta.jpg' },
  { name: 'Rice', description: 'Rice and Curry for veg.', price: 350, image: 'photo/Malabar_Biriyani.jpg' },
  { name: 'Rotty', description: 'Delicious rotty with chicken curry.', price: 250, image: 'photo/Malabar-Parota.jpg' },
  { name: 'Cutlat', description: 'Delicious cutlat and potato curry.', price: 180, image: 'photo/Carbonara-arancini-514baed.jpg' },
  { name: 'Paav Bhaji', description: 'Mashed vegetables and tastes', price: 550, image: 'photo/Paav-Bhaji-1024x538.jpg' },
  { name: 'Cake', description: 'Delicious chocolate mousse cake.', price: 250, image: 'photo/Carrot-Cake-Muffins-hero-107-ab28ca5d24284117b9cf9bf2d1a93a0b.jpg' },
  { name: 'Puttu', description: 'Kerala special breakfast items.', price: 500, image: 'photo/depositphotos_549540848-stock-photo-puttu-raw-rice-puttu-arisi.jpg' },
];

async function seedMenuItems() {
  const count = await MenuItem.countDocuments();
  if (count === 0) {
    await MenuItem.insertMany(defaultMenuItems);
    console.log('Default menu items added');
  }
}

app.get('/api/health', (req, res) => {
  res.json({
    server: 'running',
    database: databaseReady && mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  });
});

app.use(['/auth', '/api'], requireDatabase);

// Signup route
app.post('/auth/signup', async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required.' });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'Email already registered. Please login.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = new User({
      name,
      email,
      password: hashedPassword,
    });

    await newUser.save();

    return res.status(201).json({ message: 'User registered successfully!' });
  } catch (error) {
    console.error('Error in /auth/signup:', error);
    if (error.code === 11000 && error.keyPattern?.email) {
      return res.status(400).json({ message: 'Email already registered. Please login.' });
    }
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// Login route
app.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    // Optionally, you can send user data except password here
    return res.json({ message: 'Login successful!', user: { name: user.name, email: user.email } });
  } catch (error) {
    console.error('Error in /auth/login:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

app.get('/api/menu', async (req, res) => {
  try {
    const items = await MenuItem.find().sort({ createdAt: 1 });
    return res.json(items);
  } catch (error) {
    console.error('Error in GET /api/menu:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

app.post('/api/menu', async (req, res) => {
  try {
    const { name, description, price, image, available } = req.body;

    if (!name || price === undefined) {
      return res.status(400).json({ message: 'Name and price are required.' });
    }

    const item = await MenuItem.create({
      name,
      description: description || undefined,
      price: Number(price),
      image: image || undefined,
      available: available !== false,
    });

    return res.status(201).json(item);
  } catch (error) {
    console.error('Error in POST /api/menu:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

app.put('/api/menu/:id', async (req, res) => {
  try {
    const { name, description, price, image, available } = req.body;
    const updates = {
      name,
      price: Number(price),
      available: available === true,
    };

    if (description !== undefined) updates.description = description || 'Fresh item from Food IO.';
    if (image !== undefined) updates.image = image || 'photo/removebg.png';

    const item = await MenuItem.findByIdAndUpdate(
      req.params.id,
      updates,
      { new: true, runValidators: true }
    );

    if (!item) {
      return res.status(404).json({ message: 'Menu item not found.' });
    }

    return res.json(item);
  } catch (error) {
    console.error('Error in PUT /api/menu/:id:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

app.delete('/api/menu/:id', async (req, res) => {
  try {
    const item = await MenuItem.findByIdAndDelete(req.params.id);

    if (!item) {
      return res.status(404).json({ message: 'Menu item not found.' });
    }

    return res.json({ message: 'Menu item deleted.' });
  } catch (error) {
    console.error('Error in DELETE /api/menu/:id:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

app.get('/api/orders', async (req, res) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 });
    return res.json(orders);
  } catch (error) {
    console.error('Error in GET /api/orders:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

app.post('/api/orders', async (req, res) => {
  try {
    const { itemName, price, quantity, address, payment } = req.body;

    if (!itemName || price === undefined || !quantity || !address || !payment) {
      return res.status(400).json({ message: 'Item, price, quantity, address, and payment are required.' });
    }

    const order = await Order.create({
      itemName,
      price: Number(price),
      quantity: Number(quantity),
      address,
      payment,
    });

    return res.status(201).json(order);
  } catch (error) {
    console.error('Error in POST /api/orders:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

app.put('/api/orders/:id', async (req, res) => {
  try {
    const { itemName, price, quantity, address, payment, status } = req.body;

    const order = await Order.findByIdAndUpdate(
      req.params.id,
      { itemName, price: Number(price), quantity: Number(quantity), address, payment, status },
      { new: true, runValidators: true }
    );

    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    return res.json(order);
  } catch (error) {
    console.error('Error in PUT /api/orders/:id:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

app.delete('/api/orders/:id', async (req, res) => {
  try {
    const order = await Order.findByIdAndDelete(req.params.id);

    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    return res.json({ message: 'Order deleted.' });
  } catch (error) {
    console.error('Error in DELETE /api/orders/:id:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// Start server
app.listen(PORT, async () => {
  await connectDatabase();
  if (databaseReady) {
    await seedMenuItems();
  }
  console.log(`🚀 Server running on port ${PORT}`);
});
