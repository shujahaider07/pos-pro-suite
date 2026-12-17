import { useEffect, useRef, useState } from 'react';
import { useLocation, useParams, useNavigate, type Location } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Search, ArrowLeft, UtensilsCrossed } from 'lucide-react';
import type { CartItem, Product, Category, TableData } from '@/lib/mock-data';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import ProductCard from '@/components/pos/ProductCard';
import CartPanel from '@/components/pos/CartPanel';
import PaymentModal from '@/components/pos/PaymentModal';
import KOTReceipt, { BillReceipt } from '@/components/pos/KOTReceipt';
import { toast } from 'sonner';
import { useAuth } from '@/lib/pos-context';

const OrderScreen = () => {
  const { tableId, orderId: routeOrderId } = useParams();
  const navigate = useNavigate();
  const location = useLocation() as Location & { state?: { table?: TableData } };
  const { userName, userEmail } = useAuth();
  const queryClient = useQueryClient();

  const isTakeaway = tableId === 'takeaway';
  const isDelivery = tableId === 'delivery' || location.pathname.startsWith('/order/delivery');
  const isNonTableOrder = isTakeaway || isDelivery;
  const orderType = isTakeaway ? 'Takeaway' : isDelivery ? 'Delivery' : 'Dine-In';

  const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000';

  interface ChargeSettings {
    taxEnabled: boolean;
    taxPercent: number;
    serviceEnabled: boolean;
    servicePercent: number;
  }

  const { data: chargeSettings } = useQuery<ChargeSettings>({
    queryKey: ['charges'],
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/api/charges`);
      if (!res.ok) throw new Error('Failed to load charges');
      return res.json();
    },
  });

  const { data: tableFromApi, isLoading: isTableLoading } = useQuery<TableData | null>({
    queryKey: ['table', tableId],
    queryFn: async () => {
      if (!tableId || isNonTableOrder) return null;
      const response = await fetch(`${API_BASE_URL}/api/tables/${tableId}`);
      if (!response.ok) {
        throw new Error('Failed to load table');
      }
      return response.json();
    },
    enabled: !location.state?.table && !!tableId && !isNonTableOrder,
  });

  const table: TableData | null | undefined = isNonTableOrder
    ? { id: 0, name: orderType, status: 'occupied', capacity: 0 }
    : ((location.state?.table as TableData | undefined) ?? tableFromApi);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryCharges, setDeliveryCharges] = useState<number>(0);
  const [riderName, setRiderName] = useState('');

  const cartStorageKey = routeOrderId ? `pos_cart_delivery_${routeOrderId}` : `pos_cart_${tableId || 'default'}`;

  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const [activeSubcategory, setActiveSubcategory] = useState<string | null>(null);
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(cartStorageKey);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const cartEditedTableIdRef = useRef<string | null>(null);
  const markCartEdited = () => {
    cartEditedTableIdRef.current = tableId || 'default';
  };

  useEffect(() => {
    try {
      if (cartItems.length > 0) {
        localStorage.setItem(cartStorageKey, JSON.stringify(cartItems));
      } else {
        localStorage.removeItem(cartStorageKey);
      }
    } catch {
      // ignore storage errors
    }
  }, [cartItems, cartStorageKey]);
  const [elapsed] = useState(table?.elapsedMinutes || 0);
  const [showPayment, setShowPayment] = useState(false);
  const [showKOT, setShowKOT] = useState(false);
  const [showBill, setShowBill] = useState(false);
  const [paidBillItems, setPaidBillItems] = useState<CartItem[] | null>(null);
  const [isOrderPaid, setIsOrderPaid] = useState(false);
  const [currentOrderId, setCurrentOrderId] = useState<number | null>(null);
  const [currentOrderNumber, setCurrentOrderNumber] = useState<string | null>(null);
  const [kotDataToPrint, setKotDataToPrint] = useState<{
    items: CartItem[];
    allItems: CartItem[];
    kotNumber: number;
    isAddon: boolean;
  } | null>(null);

  const getKOTState = (orderId: number | null, tId: number | undefined) => {
    try {
      const key = orderId ? `kot_sent_order_${orderId}` : (tId ? `kot_sent_table_${tId}` : null);
      if (!key) return { kotCount: 0, sentQuantities: {} as Record<number, number> };
      const saved = localStorage.getItem(key);
      if (saved) {
        return JSON.parse(saved) as { kotCount: number; sentQuantities: Record<number, number> };
      }
    } catch (e) {
      console.error('Error reading KOT state', e);
    }
    return { kotCount: 0, sentQuantities: {} as Record<number, number> };
  };

  const saveKOTState = (
    orderId: number | null,
    tId: number | undefined,
    kotCount: number,
    sentQuantities: Record<number, number>
  ) => {
    try {
      const key = orderId ? `kot_sent_order_${orderId}` : (tId ? `kot_sent_table_${tId}` : null);
      if (key) {
        localStorage.setItem(key, JSON.stringify({ kotCount, sentQuantities }));
      }
    } catch (e) {
      console.error('Error saving KOT state', e);
    }
  };

  const clearKOTState = (orderId: number | null, tId: number | undefined) => {
    try {
      if (orderId) localStorage.removeItem(`kot_sent_order_${orderId}`);
      if (tId) localStorage.removeItem(`kot_sent_table_${tId}`);
    } catch (e) {
      console.error('Error clearing KOT state', e);
    }
  };

  const { data: categories = [] } = useQuery<Category[]>({
    queryKey: ['categories'],
    queryFn: async () => {
      const response = await fetch(`${API_BASE_URL}/api/categories`);
      if (!response.ok) {
        throw new Error('Failed to load categories');
      }
      return response.json();
    },
  });

  const { data: allProducts = [] } = useQuery<Product[]>({
    queryKey: ['all-products'],
    queryFn: async () => {
      const response = await fetch(`${API_BASE_URL}/api/products?availableOnly=true`);
      if (!response.ok) return [];
      return response.json();
    },
  });

  const { data: products = [], isLoading: isProductsLoading } = useQuery<Product[]>({
    queryKey: ['products', activeCategory, activeSubcategory, search],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.append('availableOnly', 'true');
      if (activeCategory && activeCategory !== 'all') params.append('categoryId', activeCategory);
      if (activeSubcategory) params.append('subcategory', activeSubcategory);
      if (search) params.append('search', search);

      const queryString = params.toString();
      const response = await fetch(`${API_BASE_URL}/api/products${queryString ? `?${queryString}` : ''}`);
      if (!response.ok) {
        throw new Error('Failed to load products');
      }
      return response.json();
    },
  });

  type ActiveOrderItem = {
    productId: number;
    name: string;
    price: number;
    quantity: number;
  };

  type ActiveOrder = {
    id: number;
    tableId: number;
    status: string;
    orderNumber: string;
    items: ActiveOrderItem[];
  };

  const { data: deliveryOrderById } = useQuery<{
    id: number;
    orderNumber: string;
    status: string;
    customerName?: string | null;
    customerPhone?: string | null;
    deliveryAddress?: string | null;
    deliveryCharges?: number;
    riderName?: string | null;
    items: ActiveOrderItem[];
  } | null>({
    queryKey: ['deliveryOrder', routeOrderId],
    queryFn: async () => {
      if (!routeOrderId) return null;
      const res = await fetch(`${API_BASE_URL}/api/orders/${routeOrderId}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!routeOrderId,
  });

  useEffect(() => {
    if (!deliveryOrderById || isProductsLoading) return;
    setCurrentOrderId(deliveryOrderById.id);
    setCurrentOrderNumber(deliveryOrderById.orderNumber);
    if (deliveryOrderById.customerName) setCustomerName(deliveryOrderById.customerName);
    if (deliveryOrderById.customerPhone) setCustomerPhone(deliveryOrderById.customerPhone);
    if (deliveryOrderById.deliveryAddress) setDeliveryAddress(deliveryOrderById.deliveryAddress);
    if (typeof deliveryOrderById.deliveryCharges === 'number') setDeliveryCharges(deliveryOrderById.deliveryCharges);
    if (deliveryOrderById.riderName) setRiderName(deliveryOrderById.riderName);

    if (cartEditedTableIdRef.current !== (tableId || 'default') && deliveryOrderById.items?.length) {
      const items: CartItem[] = deliveryOrderById.items.map(item => {
        const matched = allProducts.find(p => p.id === item.productId) ?? products.find(p => p.id === item.productId);
        const product: Product = matched ?? {
          id: item.productId,
          name: item.name,
          price: item.price,
          category: 'unknown',
          image: '🍽️',
          available: true,
        };
        return { product, quantity: item.quantity };
      });
      setCartItems(items);
    }
  }, [deliveryOrderById, isProductsLoading, allProducts, products, tableId]);

  const {
    data: activeOrder,
    dataUpdatedAt: activeOrderUpdatedAt,
    isFetchedAfterMount: activeOrderFetchedAfterMount,
    isSuccess: activeOrderLoaded,
  } = useQuery<ActiveOrder | null>({
    queryKey: ['activeOrder', table?.id],
    queryFn: async () => {
      if (!table?.id || isNonTableOrder) return null;
      const response = await fetch(`${API_BASE_URL}/api/orders/active?tableId=${table.id}`);
      if (!response.ok) {
        throw new Error('Failed to load active order');
      }
      return response.json();
    },
    enabled: !!table?.id && !isNonTableOrder,
  });

  const currentCategory = categories.find(c => c.id === activeCategory);

  useEffect(() => {
    if (!table?.id || isNonTableOrder || !activeOrderLoaded || !activeOrderFetchedAfterMount) return;

    const cartWasEdited = cartEditedTableIdRef.current === (tableId || 'default');

    if (!activeOrder) {
      setCurrentOrderId(null);
      setCurrentOrderNumber(null);
      if (!cartWasEdited) {
        setCartItems([]);
      }
      return;
    }

    setCurrentOrderId(activeOrder.id);
    setCurrentOrderNumber(activeOrder.orderNumber);
    if (cartWasEdited || isProductsLoading) return;

    const items: CartItem[] = activeOrder.items.map(item => {
      const matchedProduct = products.find(p => p.id === item.productId);
      const product: Product = matchedProduct ?? {
        id: item.productId,
        name: item.name,
        price: item.price,
        category: 'unknown',
        image: '🍽️',
        available: true,
      };

      return { product, quantity: item.quantity };
    });

    setCartItems(items);
  }, [
    activeOrder,
    activeOrderFetchedAfterMount,
    activeOrderLoaded,
    activeOrderUpdatedAt,
    isNonTableOrder,
    isProductsLoading,
    products,
    table?.id,
    tableId,
  ]);
  const addToCart = (product: Product & { dealItemsJson?: string | null }) => {
    markCartEdited();
    setCartItems(prev => {
      const existing = prev.find(i => i.product.id === product.id);
      if (existing) return prev.map(i => i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i);
      return [...prev, { product, quantity: 1 }];
    });
    toast.success(`${product.name} added`);
  };

  const updateQuantity = (productId: number, delta: number) => {
    markCartEdited();
    setCartItems(prev => prev.map(i => {
      if (i.product.id !== productId) return i;
      const newQty = i.quantity + delta;
      return newQty <= 0 ? i : { ...i, quantity: newQty };
    }));
  };

  const removeItem = (productId: number) => {
    markCartEdited();
    setCartItems(prev => prev.filter(i => i.product.id !== productId));
  };

  const clearCart = () => {
    markCartEdited();
    setCartItems([]);
    toast.info('Cart cleared');
  };

  type CreateOrderMode = 'payment' | 'hold';

  const cartSubtotal = cartItems.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const taxRate = chargeSettings?.taxEnabled ? chargeSettings.taxPercent / 100 : 0;
  const serviceRate = chargeSettings?.serviceEnabled ? chargeSettings.servicePercent / 100 : 0;
  const tax = Math.round(cartSubtotal * taxRate);
  const serviceCharge = Math.round(cartSubtotal * serviceRate);
  const grandTotal = cartSubtotal + tax + serviceCharge;

  const updateOrderMutation = useMutation({
    mutationFn: async (orderId: number) => {
      if (!table) {
        throw new Error('Table not loaded');
      }
      if (cartItems.length === 0) {
        throw new Error('Cart is empty');
      }

      const response = await fetch(`${API_BASE_URL}/api/orders/${orderId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cartItems.map(item => ({
            productId: item.product.id,
            quantity: item.quantity,
          })),
          deliveryCharges: isDelivery ? deliveryCharges : 0,
          riderName: isDelivery ? (riderName.trim() || null) : null,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to update order');
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      queryClient.invalidateQueries({ queryKey: ['table', tableId] });
      queryClient.invalidateQueries({ queryKey: ['activeOrder'] });
      queryClient.invalidateQueries({ queryKey: ['activeDeliveries'] });
    },
    onError: () => {
      toast.error('Failed to update order');
    },
  });

  const createOrderMutation = useMutation({
    mutationFn: async (mode: CreateOrderMode) => {
      if (!table) {
        throw new Error('Table not loaded');
      }
      if (cartItems.length === 0) {
        throw new Error('Cart is empty');
      }

      const createdBy = userEmail || userName || 'unknown';

      const response = await fetch(`${API_BASE_URL}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableId: isNonTableOrder ? null : table.id,
          orderType,
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
          deliveryAddress: deliveryAddress.trim() || null,
          deliveryCharges: isDelivery ? deliveryCharges : 0,
          riderName: isDelivery ? (riderName.trim() || null) : null,
          items: cartItems.map(item => ({
            productId: item.product.id,
            quantity: item.quantity,
          })),
          createdBy,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to create order');
      }

      return response.json() as Promise<{ id: number; orderNumber?: string }>;
    },
    onSuccess: (data, mode) => {
      setCurrentOrderId(data.id);
      if (data.orderNumber) {
        setCurrentOrderNumber(data.orderNumber);
      }
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      queryClient.invalidateQueries({ queryKey: ['table', tableId] });
      queryClient.invalidateQueries({ queryKey: ['activeOrder'] });
      queryClient.invalidateQueries({ queryKey: ['activeDeliveries'] });
      if (mode === 'payment') {
        setIsOrderPaid(false);
        setShowBill(true);
        toast.success('Bill generated');
      }
      if (mode === 'hold') {
        holdOrderMutation.mutate(data.id);
      }
    },
    onError: () => {
      toast.error('Failed to create order');
    },
  });

  const completeOrderMutation = useMutation({
    mutationFn: async (orderId: number) => {
      const response = await fetch(`${API_BASE_URL}/api/orders/${orderId}/complete`, {
        method: 'POST',
      });
      if (!response.ok) {
        throw new Error('Failed to complete order');
      }
    },
    onSuccess: () => {
      clearKOTState(currentOrderId, table?.id);
      setPaidBillItems([...cartItems]);
      setCartItems([]);
      setCurrentOrderId(null);
      setCurrentOrderNumber(null);
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      queryClient.invalidateQueries({ queryKey: ['table', tableId] });
      queryClient.invalidateQueries({ queryKey: ['activeOrder'] });
      queryClient.invalidateQueries({ queryKey: ['activeDeliveries'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Payment completed!');
      setIsOrderPaid(true);
      setShowPayment(false);
      setShowBill(true);
    },
    onError: () => {
      toast.error('Failed to complete order');
    },
  });

  const holdOrderMutation = useMutation({
    mutationFn: async (orderId: number) => {
      const response = await fetch(`${API_BASE_URL}/api/orders/${orderId}/hold`, {
        method: 'POST',
      });
      if (!response.ok) {
        throw new Error('Failed to hold order');
      }
    },
    onSuccess: () => {
      setCartItems([]);
      setCurrentOrderId(null);
      setCurrentOrderNumber(null);
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      queryClient.invalidateQueries({ queryKey: ['table', tableId] });
      queryClient.invalidateQueries({ queryKey: ['activeOrder'] });
      queryClient.invalidateQueries({ queryKey: ['activeDeliveries'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.info('Order held');
      navigate('/tables');
    },
    onError: () => {
      toast.error('Failed to hold order');
    },
  });

  const cancelOrderMutation = useMutation({
    mutationFn: async (orderId: number) => {
      const response = await fetch(`${API_BASE_URL}/api/orders/${orderId}/cancel`, {
        method: 'POST',
      });
      if (!response.ok) {
        throw new Error('Failed to cancel order');
      }
    },
    onSuccess: () => {
      clearKOTState(currentOrderId, table?.id);
      setCartItems([]);
      setCurrentOrderId(null);
      setCurrentOrderNumber(null);
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      queryClient.invalidateQueries({ queryKey: ['table', tableId] });
      queryClient.invalidateQueries({ queryKey: ['activeOrder'] });
      queryClient.invalidateQueries({ queryKey: ['activeDeliveries'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.error('Order cancelled');
      navigate('/tables');
    },
    onError: () => {
      toast.error('Failed to cancel order');
    },
  });

  const handlePrintKOT = async () => {
    if (cartItems.length === 0) {
      toast.error('Cart is empty');
      return;
    }

    let activeId = currentOrderId;

    if (!activeId && table) {
      try {
        const createdBy = userEmail || userName || 'Staff';
        const response = await fetch(`${API_BASE_URL}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tableId: isNonTableOrder ? null : table.id,
            orderType,
            customerName: customerName.trim() || null,
            customerPhone: customerPhone.trim() || null,
            deliveryAddress: deliveryAddress.trim() || null,
          deliveryCharges: isDelivery ? deliveryCharges : 0,
          riderName: isDelivery ? (riderName.trim() || null) : null,
            items: cartItems.map(item => ({
              productId: item.product.id,
              quantity: item.quantity,
            })),
            createdBy,
          }),
        });
        if (response.ok) {
          const data = await response.json();
          activeId = data.id;
          setCurrentOrderId(data.id);
          if (data.orderNumber) {
            setCurrentOrderNumber(data.orderNumber);
          }
          queryClient.invalidateQueries({ queryKey: ['tables'] });
          queryClient.invalidateQueries({ queryKey: ['table', tableId] });
          queryClient.invalidateQueries({ queryKey: ['activeOrder'] });
      queryClient.invalidateQueries({ queryKey: ['activeDeliveries'] });
        }
      } catch (err) {
        console.error('Failed to auto-create order for KOT', err);
      }
    } else if (activeId && table) {
      try {
        await fetch(`${API_BASE_URL}/api/orders/${activeId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: cartItems.map(item => ({
              productId: item.product.id,
              quantity: item.quantity,
            })),
          }),
        });
        queryClient.invalidateQueries({ queryKey: ['tables'] });
        queryClient.invalidateQueries({ queryKey: ['table', tableId] });
        queryClient.invalidateQueries({ queryKey: ['activeOrder'] });
      queryClient.invalidateQueries({ queryKey: ['activeDeliveries'] });
      } catch (err) {
        console.error('Failed to update order for KOT', err);
      }
    }

    const kotState = getKOTState(activeId, table?.id);
    const deltaItems: CartItem[] = [];

    cartItems.forEach(cartItem => {
      const alreadySent = kotState.sentQuantities[cartItem.product.id] || 0;
      const remainingToSend = cartItem.quantity - alreadySent;
      if (remainingToSend > 0) {
        deltaItems.push({
          product: cartItem.product,
          quantity: remainingToSend,
        });
      }
    });

    const isAddon = kotState.kotCount > 0;
    const nextKotNumber = kotState.kotCount + 1;

    if (deltaItems.length === 0 && isAddon) {
      toast.info('All items previously sent to kitchen. Showing full KOT reprint.');
      setKotDataToPrint({
        items: cartItems,
        allItems: cartItems,
        kotNumber: kotState.kotCount,
        isAddon: true,
      });
    } else {
      setKotDataToPrint({
        items: deltaItems.length > 0 ? deltaItems : cartItems,
        allItems: cartItems,
        kotNumber: nextKotNumber,
        isAddon: isAddon && deltaItems.length > 0,
      });
    }

    setShowKOT(true);
  };

  const handleKOTPrintSuccess = () => {
    if (!kotDataToPrint) return;
    const activeId = currentOrderId;
    const kotState = getKOTState(activeId, table?.id);

    const newSentQuantities: Record<number, number> = { ...kotState.sentQuantities };
    cartItems.forEach(item => {
      newSentQuantities[item.product.id] = item.quantity;
    });

    const newKotCount = kotDataToPrint.kotNumber;
    saveKOTState(activeId, table?.id, newKotCount, newSentQuantities);
  };

  const handlePrintBill = async () => {
    if (cartItems.length === 0) {
      toast.error('Cart is empty');
      return;
    }
    if (!currentOrderId && table) {
      try {
        const createdBy = userEmail || userName || 'Staff';
        const response = await fetch(`${API_BASE_URL}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tableId: isNonTableOrder ? null : table.id,
            orderType,
            customerName: customerName.trim() || null,
            customerPhone: customerPhone.trim() || null,
            deliveryAddress: deliveryAddress.trim() || null,
          deliveryCharges: isDelivery ? deliveryCharges : 0,
          riderName: isDelivery ? (riderName.trim() || null) : null,
            items: cartItems.map(item => ({
              productId: item.product.id,
              quantity: item.quantity,
            })),
            createdBy,
          }),
        });
        if (response.ok) {
          const data = await response.json();
          setCurrentOrderId(data.id);
          if (data.orderNumber) {
            setCurrentOrderNumber(data.orderNumber);
          }
          queryClient.invalidateQueries({ queryKey: ['tables'] });
          queryClient.invalidateQueries({ queryKey: ['table', tableId] });
          queryClient.invalidateQueries({ queryKey: ['activeOrder'] });
      queryClient.invalidateQueries({ queryKey: ['activeDeliveries'] });
        }
      } catch (err) {
        console.error('Failed to auto-create order for bill', err);
      }
    }
    setIsOrderPaid(false);
    setShowBill(true);
  };

  const handleProceedPayment = async () => {
    if (cartItems.length === 0) {
      toast.error('Cart is empty');
      return;
    }
    if (currentOrderId) {
      try {
        await updateOrderMutation.mutateAsync(currentOrderId);
        setIsOrderPaid(false);
        setShowBill(true);
      } catch {
        // error toast already shown in mutation
      }
    } else {
      createOrderMutation.mutate('payment');
    }
  };

  const handleHoldOrder = async () => {
    if (currentOrderId) {
      try {
        await updateOrderMutation.mutateAsync(currentOrderId);
        holdOrderMutation.mutate(currentOrderId);
      } catch {
        // error toast already shown in mutation
      }
    } else {
      createOrderMutation.mutate('hold');
    }
  };

  const handleCancelOrder = () => {
    if (currentOrderId) {
      cancelOrderMutation.mutate(currentOrderId);
    } else {
      setCartItems([]);
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      queryClient.invalidateQueries({ queryKey: ['table', tableId] });
      queryClient.invalidateQueries({ queryKey: ['activeOrder'] });
      queryClient.invalidateQueries({ queryKey: ['activeDeliveries'] });
      toast.error('Order cancelled');
      navigate('/tables');
    }
  };

  if (!table || isTableLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-muted-foreground">
        Loading table...
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-background">
      {/* Left - Products */}
      <div className="flex-1 flex flex-col min-w-0" style={{ width: '65%' }}>
        {/* Top Bar */}
        <div className="px-6 py-4 bg-card/80 backdrop-blur-xl border-b flex items-center gap-4">
          <button onClick={() => navigate('/tables')} className="p-2 rounded-xl hover:bg-muted transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <UtensilsCrossed className="w-4 h-4 text-primary" />
            <span className="font-bold">
              {isNonTableOrder ? orderType : `Table ${table.name}`}
            </span>
          </div>
          <div className="flex-1 relative ml-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search menu..."
              className="w-full h-10 pl-10 pr-4 rounded-xl border bg-muted/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
            />
          </div>
        </div>

        {isNonTableOrder && (
          <div className="px-6 py-2.5 bg-muted/40 border-b flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {orderType} Details:
            </span>
            <input
              type="text"
              value={customerName}
              onChange={e => setCustomerName(e.target.value)}
              placeholder="Customer Name (optional)"
              className="h-8 px-3 rounded-lg border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 w-44"
            />
            <input
              type="text"
              value={customerPhone}
              onChange={e => setCustomerPhone(e.target.value)}
              placeholder="Phone Number"
              className="h-8 px-3 rounded-lg border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 w-36"
            />
            {isDelivery && (
              <>
                <input
                  type="text"
                  value={deliveryAddress}
                  onChange={e => setDeliveryAddress(e.target.value)}
                  placeholder="Delivery Address"
                  className="h-8 px-3 rounded-lg border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 flex-1 min-w-[200px]"
                />
                <input
                  type="number"
                  min={0}
                  value={deliveryCharges || ''}
                  onChange={e => setDeliveryCharges(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="Delivery Charges (Rs)"
                  className="h-8 px-3 rounded-lg border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 w-40"
                />
                <input
                  type="text"
                  value={riderName}
                  onChange={e => setRiderName(e.target.value)}
                  placeholder="Rider Name"
                  className="h-8 px-3 rounded-lg border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 w-36"
                />
              </>
            )}
          </div>
        )}

        {/* Categories */}
        <div className="px-6 py-3 border-b">
          <div className="flex gap-2 overflow-x-auto pos-scrollbar pb-1">
            {categories.map(cat => (
              <button
                key={cat.id}
                onClick={() => { setActiveCategory(cat.id); setActiveSubcategory(null); }}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all duration-200 ${
                  activeCategory === cat.id
                    ? 'gradient-primary text-primary-foreground shadow-soft'
                    : 'bg-card border hover:border-primary/30 text-muted-foreground hover:text-foreground'
                }`}
              >
                <span>{cat.icon}</span>
                {cat.name}
              </button>
            ))}
          </div>
          {/* Subcategories */}
          {currentCategory?.subcategories && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="flex gap-2 mt-2 overflow-x-auto pos-scrollbar">
              <button
                onClick={() => setActiveSubcategory(null)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  !activeSubcategory ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                All
              </button>
              {currentCategory.subcategories.map(sub => (
                <button
                  key={sub}
                  onClick={() => setActiveSubcategory(sub)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    activeSubcategory === sub ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </motion.div>
          )}
        </div>

        {/* Product Grid */}
        <div className="flex-1 overflow-y-auto pos-scrollbar p-6">
          {isProductsLoading ? (
            <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
              <Search className="w-10 h-10 mb-3 opacity-20" />
              <p className="text-sm">Loading items...</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {products.filter(p => p.available).map(product => (
                  <ProductCard key={product.id} product={product} onAdd={addToCart} />
                ))}
              </div>
              {products.length === 0 && (
                <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
                  <Search className="w-10 h-10 mb-3 opacity-20" />
                  <p className="text-sm">No items found</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Right - Cart */}
      <div className="w-[35%] min-w-[340px]">
        <CartPanel
          table={table}
          items={cartItems}
          onUpdateQuantity={updateQuantity}
          onRemoveItem={removeItem}
          onPrintKOT={handlePrintKOT}
          onPrintBill={handlePrintBill}
          onHoldOrder={handleHoldOrder}
          onProceedPayment={handleProceedPayment}
          onCancelOrder={handleCancelOrder}
          onClearCart={clearCart}
          elapsedMinutes={elapsed}
          deliveryCharges={isDelivery ? deliveryCharges : 0}
        />
      </div>

      {showPayment && (
        <PaymentModal
          total={grandTotal}
          onClose={() => setShowPayment(false)}
          onPreviewBill={() => {
            setShowPayment(false);
            setShowBill(true);
          }}
          onConfirmPayment={() => {
            if (currentOrderId) {
              completeOrderMutation.mutate(currentOrderId);
            } else {
              setCartItems([]);
              queryClient.invalidateQueries({ queryKey: ['tables'] });
              queryClient.invalidateQueries({ queryKey: ['table', tableId] });
              queryClient.invalidateQueries({ queryKey: ['activeOrder'] });
      queryClient.invalidateQueries({ queryKey: ['activeDeliveries'] });
              toast.success('Payment completed!');
              setIsOrderPaid(true);
              setShowBill(true);
            }
            setShowPayment(false);
          }}
        />
      )}

      {showKOT && kotDataToPrint && (
        <KOTReceipt
          table={table}
          items={kotDataToPrint.items}
          allItems={kotDataToPrint.allItems}
          orderNumber={currentOrderNumber}
          serverName={userName || 'Staff'}
          kotNumber={kotDataToPrint.kotNumber}
          isAddon={kotDataToPrint.isAddon}
          onClose={() => setShowKOT(false)}
          onPrintSuccess={handleKOTPrintSuccess}
        />
      )}

      {showBill && (
        <BillReceipt
          table={table}
          items={isOrderPaid && paidBillItems ? paidBillItems : cartItems}
          orderNumber={currentOrderNumber}
          serverName={userName || 'Staff'}
          orderType={orderType}
          customerName={customerName.trim()}
          customerPhone={customerPhone.trim()}
          deliveryAddress={deliveryAddress.trim()}
          deliveryCharges={isDelivery ? deliveryCharges : 0}
          riderName={riderName.trim()}
          isPaid={isOrderPaid}
          onProceedPayment={() => {
            setShowBill(false);
            setShowPayment(true);
          }}
          onClose={() => {
            setShowBill(false);
            if (isOrderPaid) {
              setPaidBillItems(null);
              setCartItems([]);
              setCurrentOrderId(null);
              setCurrentOrderNumber(null);
              setIsOrderPaid(false);
              navigate('/tables');
            }
          }}
        />
      )}
    </div>
  );
};

export default OrderScreen;
