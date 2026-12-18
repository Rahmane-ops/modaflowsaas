import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useStore } from '../context/StoreContext';
import {
  DEFAULT_PRODUCT_IMAGE,
  hasCostPrice,
  isDefaultProductImage,
  resolveProductImage,
} from '../utils/categoryUtils';
import { ClothingItem } from '../types';
import {
  X,
  Plus,
  Check,
  Upload,
  Link as LinkIcon,
  Trash2,
  Camera,
  AlertCircle,
  RefreshCw,
  Hash,
  Boxes,
  SwitchCamera,
  VideoOff,
  Image as ImageIcon,
  FolderPlus,
  ChevronUp,
  Copy,
  Save,
} from 'lucide-react';

interface NewProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  productToEdit?: ClothingItem | null;
}

type ImageMode = 'upload' | 'camera' | 'url' | 'presets';
type StockMode = 'simple' | 'sizes';

export interface SizeStockItem {
  size: string;
  stock: number;
}

const ADD_NEW_CATEGORY_VALUE = '__add_new_category__';

// Tailles numériques standards pour le prêt-à-porter (optionnelles)
const STANDARD_NUMERIC_SIZES = ['32', '34', '36', '38', '40', '42', '44', '46', '48', '50', '52'];

const PRESET_IMAGES = [
  { label: 'Image par défaut générique', path: DEFAULT_PRODUCT_IMAGE, isGeneric: true },
  { label: 'Robe Soie Émeraude & Or', path: '/src/assets/images/fashion_robe_soie_1792167170521.jpg', isGeneric: false },
  { label: 'Ensemble Lin Naturel', path: '/src/assets/images/fashion_ensemble_lin_1792167171162.jpg', isGeneric: false },
  { label: 'Robe Wax Royale', path: '/src/assets/images/fashion_robe_wax_1792167171270.jpg', isGeneric: false },
  { label: 'Haut Satin Col Bénitier', path: '/src/assets/images/fashion_haut_satin_1792167171255.jpg', isGeneric: false },
];

export const NewProductModal: React.FC<NewProductModalProps> = ({
  isOpen,
  onClose,
  productToEdit = null,
}) => {
  const {
    addClothingItem,
    updateClothingItem,
    availableCategories,
    addCustomCategory,
    currentUser,
    currentBoutique,
    storeMembers,
    hasPermission,
  } = useStore();

  const isEditMode = Boolean(productToEdit);
  const memberRecord = storeMembers.find(
    (m) =>
      m.storeId === currentBoutique.id &&
      (m.userId === currentUser.id ||
        (m.email &&
          currentUser.email &&
          m.email.trim().toLowerCase() === currentUser.email.trim().toLowerCase()))
  );
  const effectiveRole = memberRecord ? memberRecord.role : currentUser.role;
  const canCreate = hasPermission('products.create');
  const canEdit =
    hasPermission('products.update') ||
    ['owner', 'admin', 'manager', 'stock_manager'].includes(effectiveRole);
  const canSubmit = isEditMode ? canEdit : canCreate;
  const canViewFinancials = hasPermission('reports.financial');
  const canCreateCategory =
    hasPermission('categories.create') || hasPermission('products.create') || canEdit;
  const [skuCopied, setSkuCopied] = useState(false);

  // Core fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('robes');
  const [priceInput, setPriceInput] = useState<string>('');
  const [costPriceInput, setCostPriceInput] = useState<string>(''); // Facultatif (vide par défaut)
  const [minStockAlert, setMinStockAlert] = useState<string>('3');

  // Inline custom category creation state
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [isSavingCategory, setIsSavingCategory] = useState(false);
  const [categoryFeedback, setCategoryFeedback] = useState<{
    type: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);
  const newCategoryInputRef = useRef<HTMLInputElement>(null);

  // Stock mode: default = simple total stock (sizes optional)
  const [stockMode, setStockMode] = useState<StockMode>('simple');
  const [simpleStockInput, setSimpleStockInput] = useState<string>('1');
  const [sizeStocks, setSizeStocks] = useState<SizeStockItem[]>([]);
  const [customSizeInput, setCustomSizeInput] = useState('');
  const [bulkQtyInput, setBulkQtyInput] = useState('');

  // Optional details
  const [colorsInput, setColorsInput] = useState('');
  const [description, setDescription] = useState('');

  // Form submission & inline validation
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Optional photo state (defaults to generic studio garment image)
  const [showPhotoTools, setShowPhotoTools] = useState(false);
  const [imageMode, setImageMode] = useState<ImageMode>('upload');
  const [selectedImage, setSelectedImage] = useState<string>(DEFAULT_PRODUCT_IMAGE);
  const [customPhotoName, setCustomPhotoName] = useState<string | null>(null);
  const [customPhotoSize, setCustomPhotoSize] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Direct camera capture state
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [hasCapturedPhoto, setHasCapturedPhoto] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isCameraDesiredRef = useRef<boolean>(false);

  // Keep selected category valid when boutique changes (skip while editing an existing category not yet in list)
  useEffect(() => {
    if (isEditMode) return;
    if (availableCategories.length > 0 && !availableCategories.some((c) => c.slug === category)) {
      setCategory(availableCategories[0].slug);
    }
  }, [availableCategories, category, isEditMode]);

  useEffect(() => {
    if (isAddingCategory) {
      setTimeout(() => newCategoryInputRef.current?.focus(), 40);
    }
  }, [isAddingCategory]);

  /**
   * Optimizes and resizes any image from the user's phone or computer
   * down to max 900px dimension and converts to JPEG Base64.
   */
  const processImageFile = (file: File): Promise<{ dataUrl: string; sizeFormatted: string }> => {
    return new Promise((resolve, reject) => {
      if (!file.type.startsWith('image/')) {
        reject(new Error("Le fichier sélectionné n'est pas une image valide (JPG, PNG, WebP requis)."));
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const MAX_WIDTH = 900;
          const MAX_HEIGHT = 900;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height = Math.round((height * MAX_WIDTH) / width);
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width = Math.round((width * MAX_HEIGHT) / height);
              height = MAX_HEIGHT;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            const rawUrl = e.target?.result as string;
            resolve({ dataUrl: rawUrl, sizeFormatted: `${Math.round(file.size / 1024)} Ko` });
            return;
          }

          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          const approximateSizeKb = Math.round((dataUrl.length * (3 / 4)) / 1024);
          resolve({ dataUrl, sizeFormatted: `~${approximateSizeKb} Ko optimisé` });
        };
        img.onerror = () => reject(new Error("Impossible de décoder le format de l'image."));
        img.src = e.target?.result as string;
      };
      reader.onerror = () => reject(new Error('Erreur lors de la lecture du fichier.'));
      reader.readAsDataURL(file);
    });
  };

  const handleFileSelection = async (file: File) => {
    setImageError(null);
    setIsProcessingImage(true);
    try {
      const result = await processImageFile(file);
      setSelectedImage(result.dataUrl);
      setCustomPhotoName(file.name);
      setCustomPhotoSize(result.sizeFormatted);
    } catch (err: any) {
      setImageError(err.message || "Erreur lors de l'import de la photo.");
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFileSelection(e.target.files[0]);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelection(e.dataTransfer.files[0]);
    }
  };

  const handleApplyUrl = () => {
    if (!urlInput.trim()) return;
    setImageError(null);

    const trimmed = urlInput.trim();
    const img = new Image();
    img.onload = () => {
      setSelectedImage(trimmed);
      setCustomPhotoName('Lien externe');
      setCustomPhotoSize('Web URL');
    };
    img.onerror = () => {
      setImageError("Impossible de charger l'image depuis cette URL. Vérifiez le lien.");
    };
    img.src = trimmed;
  };

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    setIsCameraStarting(false);
  }, []);

  const startCameraStream = useCallback(
    async (preferredFacing: 'environment' | 'user' = facingMode) => {
      stopCameraStream();
      setCameraError(null);
      setImageError(null);
      setHasCapturedPhoto(false);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          "La caméra en direct n'est pas disponible sur ce navigateur. Utilisez l'appareil photo natif ou l'importation de fichier."
        );
        return;
      }

      setIsCameraStarting(true);
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: preferredFacing },
              width: { ideal: 1280 },
              height: { ideal: 960 },
            },
            audio: false,
          });
        } catch (constraintErr: any) {
          if (
            constraintErr?.name === 'OverconstrainedError' ||
            constraintErr?.name === 'ConstraintNotSatisfiedError'
          ) {
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          } else {
            throw constraintErr;
          }
        }

        if (!isCameraDesiredRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setIsCameraActive(true);
      } catch (err: any) {
        if (!isCameraDesiredRef.current) return;
        const errName = err?.name || '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setCameraError(
            "Accès à la caméra refusé. Autorisez la caméra dans votre navigateur ou utilisez l'appareil photo natif ci-dessous."
          );
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          setCameraError(
            'Aucune caméra détectée sur cet appareil. Vous pouvez importer une photo ou utiliser un lien URL.'
          );
        } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
          setCameraError(
            'La caméra est déjà utilisée par une autre application. Fermez-la puis réessayez.'
          );
        } else {
          setCameraError(
            "Impossible de démarrer la caméra en direct. Utilisez l'appareil photo natif ou importez une photo."
          );
        }
      } finally {
        setIsCameraStarting(false);
      }
    },
    [facingMode, stopCameraStream]
  );

  useEffect(() => {
    if (!isOpen || !showPhotoTools || imageMode !== 'camera') {
      isCameraDesiredRef.current = false;
      stopCameraStream();
      return;
    }
    if (!hasCapturedPhoto) {
      isCameraDesiredRef.current = true;
      startCameraStream(facingMode);
    } else {
      isCameraDesiredRef.current = false;
    }
    return () => {
      isCameraDesiredRef.current = false;
      stopCameraStream();
    };
  }, [isOpen, showPhotoTools, imageMode, facingMode, hasCapturedPhoto, startCameraStream, stopCameraStream]);

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError("Le flux vidéo n'est pas encore prêt. Patientez une seconde et réessayez.");
      return;
    }

    const MAX_WIDTH = 900;
    const MAX_HEIGHT = 900;
    let width = video.videoWidth;
    let height = video.videoHeight;

    if (width > height) {
      if (width > MAX_WIDTH) {
        height = Math.round((height * MAX_WIDTH) / width);
        width = MAX_WIDTH;
      }
    } else {
      if (height > MAX_HEIGHT) {
        width = Math.round((width * MAX_HEIGHT) / height);
        height = MAX_HEIGHT;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCameraError("Impossible de capturer l'image depuis le flux vidéo.");
      return;
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(video, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const approximateSizeKb = Math.round((dataUrl.length * (3 / 4)) / 1024);
    const now = new Date();
    const timeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    setSelectedImage(dataUrl);
    setCustomPhotoName(`Photo caméra · ${timeLabel}`);
    setCustomPhotoSize(`~${approximateSizeKb} Ko optimisé`);
    setImageError(null);
    setHasCapturedPhoto(true);
    stopCameraStream();
  };

  const handleSwitchCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    setHasCapturedPhoto(false);
  };

  const handleRetakePhoto = () => {
    setHasCapturedPhoto(false);
    setCameraError(null);
  };

  const handleResetImage = () => {
    stopCameraStream();
    setSelectedImage(DEFAULT_PRODUCT_IMAGE);
    setCustomPhotoName(null);
    setCustomPhotoSize(null);
    setUrlInput('');
    setImageError(null);
    setCameraError(null);
    setHasCapturedPhoto(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (nativeCameraInputRef.current) nativeCameraInputRef.current.value = '';
  };

  const handleOpenPhotoMode = (mode: ImageMode) => {
    if (showPhotoTools && imageMode === mode) {
      setShowPhotoTools(false);
      return;
    }
    if (mode === 'camera') {
      setHasCapturedPhoto(false);
    }
    setImageMode(mode);
    setShowPhotoTools(true);
  };

  // Inline custom category handler
  const handleSelectCategoryChange = (value: string) => {
    setCategoryFeedback(null);
    if (value === ADD_NEW_CATEGORY_VALUE) {
      setIsAddingCategory(true);
      setNewCategoryName('');
      return;
    }
    setCategory(value);
  };

  const handleCreateCategory = async () => {
    if (!canCreateCategory || isSavingCategory) return;
    setCategoryFeedback(null);
    setIsSavingCategory(true);
    try {
      const result = await addCustomCategory(newCategoryName);
      if (result.success && result.category) {
        setCategory(result.category.slug);
        setNewCategoryName('');
        setIsAddingCategory(false);
        setCategoryFeedback({
          type: result.alreadyExists ? 'info' : 'success',
          message: result.alreadyExists
            ? result.message || `Catégorie « ${result.category.label} » déjà existante et sélectionnée.`
            : `Catégorie « ${result.category.label} » ajoutée pour cette boutique.`,
        });
      } else {
        setCategoryFeedback({
          type: 'error',
          message: result.message || "Impossible d'ajouter cette catégorie.",
        });
      }
    } finally {
      setIsSavingCategory(false);
    }
  };

  // Stock calculations & mode toggle
  const totalCalculatedStock = sizeStocks.reduce(
    (sum, item) => sum + (Math.max(0, Number(item.stock)) || 0),
    0
  );

  const handleSwitchStockMode = (nextMode: StockMode) => {
    if (nextMode === stockMode) return;
    setFormError(null);
    if (nextMode === 'simple' && totalCalculatedStock > 0) {
      setSimpleStockInput(String(totalCalculatedStock));
    }
    setStockMode(nextMode);
  };

  const handleSimpleStockDelta = (delta: number) => {
    const current = parseInt(simpleStockInput, 10);
    const next = Math.max(0, (Number.isFinite(current) ? current : 0) + delta);
    setSimpleStockInput(String(next));
  };

  const handleToggleStandardSize = (sz: string) => {
    setFormError(null);
    if (sizeStocks.some((item) => item.size === sz)) {
      setSizeStocks((prev) => prev.filter((item) => item.size !== sz));
    } else {
      setSizeStocks((prev) =>
        [...prev, { size: sz, stock: 2 }].sort(
          (a, b) => (Number(a.size) || 0) - (Number(b.size) || 0)
        )
      );
    }
  };

  const handleAddCustomSize = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = customSizeInput.trim().replace(/^T\./i, '');
    if (!clean) return;
    setFormError(null);
    if (!sizeStocks.some((item) => item.size === clean)) {
      setSizeStocks((prev) =>
        [...prev, { size: clean, stock: 2 }].sort(
          (a, b) => (Number(a.size) || 0) - (Number(b.size) || 0)
        )
      );
    }
    setCustomSizeInput('');
  };

  const handleUpdateSizeQty = (size: string, qty: number) => {
    setSizeStocks((prev) =>
      prev.map((item) => (item.size === size ? { ...item, stock: Math.max(0, qty) } : item))
    );
  };

  const handleQuickDelta = (size: string, delta: number) => {
    setSizeStocks((prev) =>
      prev.map((item) =>
        item.size === size
          ? { ...item, stock: Math.max(0, (Number(item.stock) || 0) + delta) }
          : item
      )
    );
  };

  const handleRemoveSize = (size: string) => {
    setSizeStocks((prev) => prev.filter((item) => item.size !== size));
  };

  const handleApplyBulkQty = () => {
    const qty = parseInt(bulkQtyInput, 10);
    if (isNaN(qty) || qty < 0) return;
    setSizeStocks((prev) => prev.map((item) => ({ ...item, stock: qty })));
    setBulkQtyInput('');
  };

  const resetForm = () => {
    setName('');
    setPriceInput('');
    setCostPriceInput('');
    setMinStockAlert('3');
    setStockMode('simple');
    setSimpleStockInput('1');
    setSizeStocks([]);
    setCustomSizeInput('');
    setBulkQtyInput('');
    setColorsInput('');
    setDescription('');
    setIsAddingCategory(false);
    setNewCategoryName('');
    setCategoryFeedback(null);
    setFormError(null);
    setShowPhotoTools(false);
    setImageMode('upload');
    handleResetImage();
  };

  // Pre-fill all fields when opening in Edit Mode, or reset cleanly for Create Mode
  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      setSkuCopied(false);
      return;
    }

    if (productToEdit) {
      setName(productToEdit.name || '');
      setCategory(productToEdit.category || availableCategories[0]?.slug || 'robes');
      setPriceInput(
        typeof productToEdit.price === 'number' && Number.isFinite(productToEdit.price)
          ? String(productToEdit.price)
          : ''
      );
      setCostPriceInput(
        hasCostPrice(productToEdit.costPrice) ? String(productToEdit.costPrice) : ''
      );
      setMinStockAlert(String(Math.max(0, Number(productToEdit.minStockAlert) || 0)));

      const hasDefinedSizes = Array.isArray(productToEdit.sizes) && productToEdit.sizes.length > 0;
      setSimpleStockInput(String(Math.max(0, Number(productToEdit.stock) || 0)));
      if (hasDefinedSizes) {
        setStockMode('sizes');
        const rows: SizeStockItem[] = productToEdit.sizes.map((sz) => ({
          size: sz,
          stock: Math.max(
            0,
            Number(
              productToEdit.sizeStock?.[sz] ??
                Math.floor((Number(productToEdit.stock) || 0) / productToEdit.sizes.length)
            ) || 0
          ),
        }));
        setSizeStocks(rows);
      } else {
        setStockMode('simple');
        setSizeStocks([]);
      }

      setCustomSizeInput('');
      setBulkQtyInput('');
      setColorsInput(
        (productToEdit.colors || [])
          .filter((c) => c && c.trim().toLowerCase() !== 'unique')
          .join(', ')
      );
      setDescription(productToEdit.description || '');
      setIsAddingCategory(false);
      setNewCategoryName('');
      setCategoryFeedback(null);
      setFormError(null);
      setShowPhotoTools(false);
      setImageMode('upload');
      setImageError(null);
      setCameraError(null);
      setHasCapturedPhoto(false);

      const resolvedImg = resolveProductImage(productToEdit.imageUrl);
      setSelectedImage(resolvedImg);
      if (isDefaultProductImage(resolvedImg)) {
        setCustomPhotoName(null);
        setCustomPhotoSize(null);
        setUrlInput('');
      } else if (resolvedImg.startsWith('http')) {
        setCustomPhotoName('Lien externe');
        setCustomPhotoSize('Web URL');
        setUrlInput(resolvedImg);
      } else {
        setCustomPhotoName('Photo actuelle');
        setCustomPhotoSize(null);
        setUrlInput('');
      }
      setSkuCopied(false);
    } else {
      resetForm();
      if (availableCategories.length > 0) {
        setCategory(availableCategories[0].slug);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, productToEdit?.id]);

  const handleCopySku = () => {
    if (!productToEdit?.sku) return;
    navigator.clipboard?.writeText(productToEdit.sku).catch(() => {});
    setSkuCopied(true);
    setTimeout(() => setSkuCopied(false), 1800);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!canSubmit) {
      setFormError(
        isEditMode
          ? "Accès refusé : votre rôle ne dispose pas de la permission de modifier cet article."
          : "Accès refusé : votre rôle ne dispose pas de la permission d'ajouter un article."
      );
      return;
    }

    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Veuillez saisir le nom du modèle ou du vêtement.');
      return;
    }

    const parsedPrice = Number(priceInput);
    if (priceInput.trim() === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setFormError('Veuillez saisir un prix de vente client valide.');
      return;
    }

    // Optional costPrice: undefined if left empty
    let parsedCostPrice: number | undefined = undefined;
    if (costPriceInput.trim() !== '') {
      const candidate = Number(costPriceInput);
      if (!Number.isFinite(candidate) || candidate < 0) {
        setFormError('Le prix de revient / achat doit être un nombre positif ou laissé vide.');
        return;
      }
      parsedCostPrice = candidate;
    }

    const parsedAlert = Math.max(0, parseInt(minStockAlert, 10) || 0);

    let finalStock = 0;
    let activeSizes: string[] = [];
    let sizeStockMap: Record<string, number> | undefined = undefined;

    if (stockMode === 'simple') {
      const parsedSimpleStock = parseInt(simpleStockInput, 10);
      if (simpleStockInput.trim() === '' || isNaN(parsedSimpleStock) || parsedSimpleStock < 0) {
        setFormError('Veuillez saisir une quantité de stock total valide (0 ou plus).');
        return;
      }
      finalStock = parsedSimpleStock;
      activeSizes = [];
      sizeStockMap = undefined;
    } else {
      const validRows = sizeStocks.filter((s) => s.size.trim().length > 0);
      if (validRows.length === 0) {
        setFormError(
          'Sélectionnez au moins une taille ou passez en mode « Stock total simple ».'
        );
        return;
      }
      activeSizes = validRows.map((s) => s.size.trim());
      sizeStockMap = {};
      validRows.forEach((s) => {
        sizeStockMap![s.size.trim()] = Math.max(0, Number(s.stock) || 0);
      });
      finalStock = Object.values(sizeStockMap).reduce((a, b) => a + b, 0);
    }

    const colors = colorsInput
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);

    setIsSubmitting(true);
    try {
      if (isEditMode && productToEdit) {
        await updateClothingItem(productToEdit.id, {
          name: cleanName,
          category: category || productToEdit.category || availableCategories[0]?.slug || 'robes',
          price: parsedPrice,
          costPrice: parsedCostPrice,
          stock: finalStock,
          minStockAlert: parsedAlert,
          sizes: activeSizes,
          sizeStock: sizeStockMap,
          colors: colors.length > 0 ? colors : ['Unique'],
          description: description.trim(),
          imageUrl: selectedImage || DEFAULT_PRODUCT_IMAGE,
        });
      } else {
        await addClothingItem({
          name: cleanName,
          category: category || availableCategories[0]?.slug || 'robes',
          price: parsedPrice,
          ...(parsedCostPrice !== undefined ? { costPrice: parsedCostPrice } : {}),
          stock: finalStock,
          minStockAlert: parsedAlert,
          sizes: activeSizes,
          ...(sizeStockMap ? { sizeStock: sizeStockMap } : {}),
          colors: colors.length > 0 ? colors : ['Unique'],
          description: description.trim(),
          imageUrl: selectedImage || DEFAULT_PRODUCT_IMAGE,
        });
      }

      resetForm();
      onClose();
    } catch (err: any) {
      setFormError(err?.message || "Erreur lors de l'enregistrement de l'article.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const usingDefaultGenericImage = isDefaultProductImage(selectedImage);
  const isCustomUploaded = selectedImage.startsWith('data:');
  const isExternalUrl = selectedImage.startsWith('http');

  const photoSourceLabel = usingDefaultGenericImage
    ? 'Image par défaut générique'
    : isCustomUploaded
    ? 'Photo importée'
    : isExternalUrl
    ? 'Lien Web'
    : 'Modèle prédéfini';

  // Live margin & stock delta previews
  const livePriceNum = priceInput.trim() !== '' ? Number(priceInput) : NaN;
  const liveCostNum = costPriceInput.trim() !== '' ? Number(costPriceInput) : NaN;
  const hasLiveMargin =
    canViewFinancials &&
    Number.isFinite(livePriceNum) &&
    livePriceNum >= 0 &&
    Number.isFinite(liveCostNum) &&
    liveCostNum >= 0;
  const liveMarginValue = hasLiveMargin ? livePriceNum - liveCostNum : null;
  const liveMarginPct =
    hasLiveMargin && livePriceNum > 0
      ? Math.round(((livePriceNum - liveCostNum) / livePriceNum) * 100)
      : null;

  const previewTargetStock =
    stockMode === 'simple'
      ? Math.max(0, parseInt(simpleStockInput, 10) || 0)
      : totalCalculatedStock;
  const editStockDelta =
    isEditMode && productToEdit ? previewTargetStock - (Number(productToEdit.stock) || 0) : 0;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-xl w-full my-auto shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-slate-900 tracking-tight">
                {isEditMode ? 'Modifier la fiche article' : 'Ajouter un nouveau vêtement'}
              </h2>
              {isEditMode && productToEdit?.sku && (
                <button
                  type="button"
                  onClick={handleCopySku}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[10px] font-mono font-bold text-slate-700 cursor-pointer transition-colors"
                  title="Copier la référence SKU"
                >
                  <span>{productToEdit.sku}</span>
                  {skuCopied ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3 text-slate-400" />
                  )}
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {isEditMode
                ? 'Modifiez le nom, la catégorie, les prix, le stock, la photo ou les détails. Toute modification est tracée.'
                : 'Catalogue & Stock · Seuls le nom, la catégorie, le prix de vente et le stock sont requis.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre"
            className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5 flex-1 text-xs">
          {/* Global inline validation error */}
          {formError && (
            <div
              role="alert"
              className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* 1. Nom du modèle */}
          <div>
            <label htmlFor="new-product-name" className="block font-semibold text-slate-800 mb-1.5">
              Nom du modèle / vêtement <span className="text-rose-600">*</span>
            </label>
            <input
              id="new-product-name"
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="Ex: Robe Portefeuille Satin Soie, Sac Cuir Noir..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {/* 2. Catégorie (avec ajout direct inline) & Alerte stock bas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label htmlFor="new-product-category" className="font-semibold text-slate-800">
                  Catégorie <span className="text-rose-600">*</span>
                </label>
                {canCreateCategory && !isAddingCategory && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingCategory(true);
                      setCategoryFeedback(null);
                      setNewCategoryName('');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Nouvelle</span>
                  </button>
                )}
              </div>
              <select
                id="new-product-category"
                value={category}
                onChange={(e) => handleSelectCategoryChange(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
              >
                {availableCategories.map((cat) => (
                  <option key={cat.slug} value={cat.slug}>
                    {cat.label}
                  </option>
                ))}
                {canCreateCategory && (
                  <option value={ADD_NEW_CATEGORY_VALUE}>
                    + Ajouter une nouvelle catégorie...
                  </option>
                )}
              </select>
            </div>

            <div>
              <label htmlFor="new-product-alert" className="block font-semibold text-slate-800 mb-1.5">
                Alerte stock bas <span className="font-normal text-slate-400">(facultatif)</span>
              </label>
              <input
                id="new-product-alert"
                type="number"
                min="0"
                value={minStockAlert}
                onChange={(e) => setMinStockAlert(e.target.value)}
                placeholder="3"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono tabular-nums font-semibold text-slate-900 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Inline new category creator */}
          {isAddingCategory && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 text-xs flex items-center gap-1.5">
                  <FolderPlus className="w-3.5 h-3.5 text-blue-600" />
                  <span>Nouvelle catégorie pour cette boutique</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingCategory(false);
                    setNewCategoryName('');
                    setCategoryFeedback(null);
                  }}
                  className="text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Annuler
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={newCategoryInputRef}
                  type="text"
                  maxLength={50}
                  value={newCategoryName}
                  onChange={(e) => {
                    setNewCategoryName(e.target.value);
                    if (categoryFeedback?.type === 'error') setCategoryFeedback(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCreateCategory();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setIsAddingCategory(false);
                      setNewCategoryName('');
                    }
                  }}
                  placeholder="Ex: Boubous, Chaussures, Sacs à main..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCreateCategory}
                  disabled={isSavingCategory || newCategoryName.trim().length < 2}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  {isSavingCategory ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>Ajouter</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Sauvegardée en ligne et immédiatement disponible dans les filtres du stock et du catalogue.
              </p>
            </div>
          )}

          {categoryFeedback && (
            <p
              role={categoryFeedback.type === 'error' ? 'alert' : 'status'}
              className={`text-[11px] font-medium flex items-center gap-1.5 -mt-2 ${
                categoryFeedback.type === 'error'
                  ? 'text-rose-600'
                  : categoryFeedback.type === 'success'
                  ? 'text-emerald-700'
                  : 'text-slate-600'
              }`}
            >
              {categoryFeedback.type === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Check className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{categoryFeedback.message}</span>
            </p>
          )}

          {/* 3. Prix de vente (obligatoire) & Prix de revient / achat (facultatif) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="new-product-price" className="block font-semibold text-slate-800 mb-1.5">
                Prix de vente client (FCFA) <span className="text-rose-600">*</span>
              </label>
              <input
                id="new-product-price"
                type="number"
                min="0"
                step="100"
                required
                value={priceInput}
                onChange={(e) => {
                  setPriceInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Ex: 25000"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono tabular-nums font-bold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="new-product-cost" className="block font-semibold text-slate-800 mb-1.5">
                Prix de revient / achat (FCFA){' '}
                <span className="font-normal text-slate-400">(facultatif)</span>
              </label>
              <input
                id="new-product-cost"
                type="number"
                min="0"
                step="100"
                value={costPriceInput}
                onChange={(e) => {
                  setCostPriceInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Laisser vide si non connu"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono tabular-nums text-slate-800 placeholder:font-sans placeholder:text-slate-400 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Affiché « Non renseigné » (marge masquée) si vide.
              </p>
            </div>
          </div>

          {/* Live margin preview (only visible if user has financial report permission) */}
          {canViewFinancials && (
            <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs -mt-1">
              <span className="text-slate-600 font-medium">Marge brute estimée :</span>
              {liveMarginValue !== null ? (
                <span
                  className={`font-mono tabular-nums font-bold ${
                    liveMarginValue < 0 ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {liveMarginValue >= 0 ? '+' : ''}
                  {liveMarginValue.toLocaleString('fr-FR')} FCFA
                  {liveMarginPct !== null ? ` (${liveMarginPct}%)` : ''}
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">
                  Non renseigné (marge masquée)
                </span>
              )}
            </div>
          )}

          {/* 4. Gestion du stock : Stock total simple (défaut) ou Tailles numériques (facultatif) */}
          <div className="pt-4 border-t border-slate-200 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <p className="font-semibold text-slate-900 text-xs flex items-center gap-1.5">
                  <Boxes className="w-4 h-4 text-blue-600" />
                  <span>
                    {isEditMode ? 'Stock actuel' : 'Stock initial'}{' '}
                    <span className="text-rose-600">*</span>
                  </span>
                </p>
                {isEditMode && productToEdit ? (
                  <p className="text-[11px] text-slate-600 mt-0.5 font-mono tabular-nums">
                    Ancien : {productToEdit.stock} → Nouveau : {previewTargetStock}{' '}
                    <span
                      className={`font-bold ${
                        editStockDelta > 0
                          ? 'text-emerald-700'
                          : editStockDelta < 0
                          ? 'text-rose-600'
                          : 'text-slate-400'
                      }`}
                    >
                      ({editStockDelta > 0 ? `+${editStockDelta}` : editStockDelta})
                    </span>
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Saisissez un stock total simple ou détaillez par tailles en option.
                  </p>
                )}
              </div>

              {/* Segmented mode control */}
              <div
                role="tablist"
                aria-label="Mode de saisie du stock"
                className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80 self-start sm:self-auto"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={stockMode === 'simple'}
                  onClick={() => handleSwitchStockMode('simple')}
                  className={`px-3 py-1.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    stockMode === 'simple'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Stock total
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={stockMode === 'sizes'}
                  onClick={() => handleSwitchStockMode('sizes')}
                  className={`px-3 py-1.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    stockMode === 'sizes'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Par tailles (option)
                </button>
              </div>
            </div>

            {stockMode === 'simple' ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <label htmlFor="new-product-simple-stock" className="block font-semibold text-slate-900 text-xs">
                    Quantité totale en stock (sans tailles) <span className="text-rose-600">*</span>
                  </label>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Enregistré en stock global · Vendu sous le libellé « Unique ».
                  </p>
                </div>

                <div className="flex items-center gap-1.5 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => handleSimpleStockDelta(-1)}
                    aria-label="Diminuer le stock total de 1"
                    className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    id="new-product-simple-stock"
                    type="number"
                    min="0"
                    required
                    value={simpleStockInput}
                    onChange={(e) => {
                      setSimpleStockInput(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    className="w-24 h-9 px-3 rounded-lg border border-slate-200 bg-white text-center font-mono tabular-nums font-bold text-sm text-slate-900 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleSimpleStockDelta(1)}
                    aria-label="Augmenter le stock total de 1"
                    className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800 text-xs flex items-center gap-1.5">
                    <Hash className="w-3.5 h-3.5 text-blue-600" />
                    <span>Tailles numériques &amp; stock par taille</span>
                    <span className="font-normal text-slate-400">(facultatif)</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums font-bold text-slate-900">
                    Total : {totalCalculatedStock} pièce{totalCalculatedStock > 1 ? 's' : ''}
                  </span>
                </div>

                {/* Quick standard numeric sizes */}
                <div>
                  <span className="text-[11px] font-medium text-slate-600 block mb-1.5">
                    Sélection rapide :
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {STANDARD_NUMERIC_SIZES.map((sz) => {
                      const isSelected = sizeStocks.some((item) => item.size === sz);
                      return (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => handleToggleStandardSize(sz)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-mono tabular-nums font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
                            isSelected
                              ? 'bg-blue-600 text-white'
                              : 'bg-white text-slate-700 border border-slate-200 hover:border-blue-400 hover:bg-blue-50/50'
                          }`}
                          title={isSelected ? `Retirer la taille ${sz}` : `Ajouter la taille ${sz}`}
                        >
                          <span>{sz}</span>
                          {isSelected ? (
                            <Check className="w-3 h-3 text-white" />
                          ) : (
                            <Plus className="w-3 h-3 text-slate-400" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom size input */}
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={customSizeInput}
                    onChange={(e) => setCustomSizeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomSize();
                      }
                    }}
                    placeholder="Autre taille (ex: S, M, L, 30, 54...)"
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs w-56 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddCustomSize()}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter</span>
                  </button>
                </div>

                {/* Configured sizes grid */}
                {sizeStocks.length > 0 ? (
                  <div className="pt-2.5 border-t border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-semibold text-slate-700">
                        {sizeStocks.length} taille{sizeStocks.length > 1 ? 's' : ''} sélectionnée{sizeStocks.length > 1 ? 's' : ''}
                      </span>

                      <div className="flex items-center gap-1.5 text-[11px]">
                        <span className="text-slate-500 hidden sm:inline">Même stock :</span>
                        <input
                          type="number"
                          min="0"
                          value={bulkQtyInput}
                          onChange={(e) => setBulkQtyInput(e.target.value)}
                          placeholder="Qté"
                          className="w-14 px-2 py-1 rounded-lg border border-slate-200 bg-white text-center font-mono tabular-nums text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleApplyBulkQty}
                          className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold text-[11px] cursor-pointer"
                        >
                          Appliquer
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                      {sizeStocks.map((item) => (
                        <div
                          key={item.size}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white border border-slate-200"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono tabular-nums font-bold text-xs text-slate-900 px-1.5">
                              T.{item.size}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleQuickDelta(item.size, -1)}
                              className="w-7 h-7 rounded border border-slate-200 flex items-center justify-center font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                              title="Diminuer de 1"
                            >
                              −
                            </button>
                            <input
                              type="number"
                              min="0"
                              value={item.stock}
                              onChange={(e) =>
                                handleUpdateSizeQty(item.size, parseInt(e.target.value, 10) || 0)
                              }
                              className="w-12 px-1.5 py-1 border border-slate-200 rounded text-center font-mono tabular-nums font-bold text-xs text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleQuickDelta(item.size, 1)}
                              className="w-7 h-7 rounded border border-slate-200 flex items-center justify-center font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                              title="Ajouter 1"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveSize(item.size)}
                              className="w-7 h-7 ml-0.5 rounded text-rose-500 hover:bg-rose-50 flex items-center justify-center cursor-pointer transition-colors"
                              title="Supprimer cette taille"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span>Aucune taille choisie. Cliquez sur une taille ci-dessus pour détailler le stock.</span>
                    <button
                      type="button"
                      onClick={() => handleSwitchStockMode('simple')}
                      className="font-semibold text-blue-600 hover:text-blue-700 cursor-pointer whitespace-nowrap"
                    >
                      Utiliser le stock total simple
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 5. Photo du vêtement (facultative — image par défaut générique si vide) */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-semibold text-slate-900 text-xs flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-blue-600" />
                <span>Photo du vêtement</span>
                <span className="font-normal text-slate-400">(facultatif)</span>
              </span>

              {/* Quick photo source buttons */}
              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-[11px] font-medium overflow-x-auto border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => handleOpenPhotoMode('camera')}
                  className={`px-2.5 py-1 rounded-md transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    showPhotoTools && imageMode === 'camera'
                      ? 'bg-white text-blue-700 font-semibold shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Camera className="w-3 h-3" />
                  <span>Prendre photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenPhotoMode('upload')}
                  className={`px-2.5 py-1 rounded-md transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    showPhotoTools && imageMode === 'upload'
                      ? 'bg-white text-blue-700 font-semibold shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Upload className="w-3 h-3" />
                  <span>Importer</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenPhotoMode('url')}
                  className={`px-2.5 py-1 rounded-md transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    showPhotoTools && imageMode === 'url'
                      ? 'bg-white text-blue-700 font-semibold shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LinkIcon className="w-3 h-3" />
                  <span>Lien URL</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenPhotoMode('presets')}
                  className={`px-2.5 py-1 rounded-md transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    showPhotoTools && imageMode === 'presets'
                      ? 'bg-white text-blue-700 font-semibold shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ImageIcon className="w-3 h-3" />
                  <span>Modèles</span>
                </button>
              </div>
            </div>

            {/* Hidden file & native camera inputs */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png, image/jpeg, image/webp, image/gif, image/heic, image/*"
              onChange={handleFileInputChange}
              className="hidden"
            />
            <input
              ref={nativeCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                handleFileInputChange(e);
                setHasCapturedPhoto(true);
              }}
              className="hidden"
            />

            {/* Live Preview Strip (always visible, quiet unboxed metadata) */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-lg overflow-hidden bg-white border border-slate-200 shrink-0">
                  <img
                    src={selectedImage}
                    alt="Aperçu de l'article"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.src = DEFAULT_PRODUCT_IMAGE;
                    }}
                  />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 text-xs truncate">
                    {photoSourceLabel}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">
                    {usingDefaultGenericImage
                      ? "Appliquée automatiquement si vous n'ajoutez pas de photo."
                      : `${customPhotoName || 'Visuel personnalisé'}${
                          customPhotoSize ? ` · ${customPhotoSize}` : ''
                        }`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!usingDefaultGenericImage && (
                  <button
                    type="button"
                    onClick={handleResetImage}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                    title="Revenir à l'image par défaut générique"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Retirer</span>
                  </button>
                )}
                {showPhotoTools && (
                  <button
                    type="button"
                    onClick={() => setShowPhotoTools(false)}
                    className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                    title="Masquer les options photo"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {imageError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{imageError}</span>
              </div>
            )}

            {/* Expandable Photo Source Tool Panel */}
            {showPhotoTools && (
              <div>
                {/* TAB 0: DIRECT CAMERA CAPTURE */}
                {imageMode === 'camera' && (
                  <div className="space-y-3">
                    {hasCapturedPhoto && isCustomUploaded ? (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-3">
                        <div className="relative rounded-lg overflow-hidden bg-slate-950 aspect-[4/3] max-h-60 mx-auto border border-emerald-200">
                          <img
                            src={selectedImage}
                            alt="Photo capturée de l'article"
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-emerald-800 font-semibold text-xs">
                            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>Photo capturée et prête</span>
                          </div>
                          <button
                            type="button"
                            onClick={handleRetakePhoto}
                            className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Reprendre</span>
                          </button>
                        </div>
                      </div>
                    ) : cameraError ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-center space-y-3">
                        <div className="w-9 h-9 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                          <VideoOff className="w-4 h-4" />
                        </div>
                        <div className="space-y-1 max-w-md mx-auto">
                          <p className="font-semibold text-slate-900 text-xs">
                            Caméra en direct indisponible
                          </p>
                          <p className="text-[11px] text-slate-700">{cameraError}</p>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => startCameraStream(facingMode)}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Réessayer</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => nativeCameraInputRef.current?.click()}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            <span>Appareil photo natif</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setImageMode('upload');
                              fileInputRef.current?.click();
                            }}
                            className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>Choisir un fichier</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-slate-200 bg-slate-950 overflow-hidden">
                        <div className="relative aspect-[4/3] max-h-60 w-full bg-slate-950 flex items-center justify-center overflow-hidden">
                          <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            className={`w-full h-full object-cover ${
                              facingMode === 'user' ? 'scale-x-[-1]' : ''
                            }`}
                          />
                          {isCameraStarting && (
                            <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-2 text-white">
                              <RefreshCw className="w-5 h-5 animate-spin text-blue-400" />
                              <span className="text-xs font-medium">
                                Activation de la caméra...
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="p-3 bg-slate-900 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handleSwitchCamera}
                              disabled={isCameraStarting}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <SwitchCamera className="w-3.5 h-3.5" />
                              <span>
                                {facingMode === 'environment' ? 'Caméra arrière' : 'Caméra avant'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => nativeCameraInputRef.current?.click()}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium whitespace-nowrap cursor-pointer"
                            >
                              Appareil natif
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={handleCapturePhoto}
                            disabled={!isCameraActive || isCameraStarting}
                            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 disabled:text-slate-400 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                          >
                            <Camera className="w-4 h-4" />
                            <span>Capturer</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 1: UPLOAD FROM DEVICE */}
                {imageMode === 'upload' && (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-all ${
                      isDragOver
                        ? 'border-blue-500 bg-blue-50/70'
                        : 'border-slate-300 hover:border-blue-400 bg-slate-50/60 hover:bg-slate-50'
                    }`}
                  >
                    {isProcessingImage ? (
                      <div className="py-3 flex flex-col items-center justify-center gap-2">
                        <RefreshCw className="w-5 h-5 text-blue-600 animate-spin" />
                        <p className="font-semibold text-slate-800">
                          Optimisation de l&apos;image...
                        </p>
                      </div>
                    ) : (
                      <div className="py-1.5 flex flex-col items-center justify-center gap-1.5">
                        <Upload className="w-5 h-5 text-blue-600" />
                        <p className="font-semibold text-slate-900 text-xs">
                          Cliquez pour importer une photo ou glissez-déposez ici
                        </p>
                        <p className="text-[11px] text-slate-500">
                          JPG, PNG, WebP · Optimisée automatiquement pour le catalogue
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: EXTERNAL URL */}
                {imageMode === 'url' && (
                  <div className="space-y-1.5">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <LinkIcon className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="url"
                          value={urlInput}
                          onChange={(e) => setUrlInput(e.target.value)}
                          placeholder="https://exemple.com/photos/article.jpg"
                          className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleApplyUrl}
                        className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
                      >
                        Appliquer
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Collez un lien direct vers une image hébergée en ligne.
                    </p>
                  </div>
                )}

                {/* TAB 3: PRESETS (including generic default) */}
                {imageMode === 'presets' && (
                  <div className="grid grid-cols-5 gap-2">
                    {PRESET_IMAGES.map((img) => {
                      const isSelected = img.isGeneric
                        ? usingDefaultGenericImage
                        : selectedImage === img.path;
                      return (
                        <button
                          key={img.label}
                          type="button"
                          onClick={() => {
                            setSelectedImage(img.path);
                            setCustomPhotoName(img.isGeneric ? null : img.label);
                            setCustomPhotoSize(null);
                          }}
                          className={`relative rounded-lg overflow-hidden aspect-square border-2 transition-all cursor-pointer ${
                            isSelected
                              ? 'border-blue-600 ring-2 ring-blue-600/20'
                              : 'border-slate-200 opacity-80 hover:opacity-100'
                          }`}
                          title={img.label}
                        >
                          <img
                            src={img.path}
                            alt={img.label}
                            className="w-full h-full object-cover"
                          />
                          {isSelected && (
                            <div className="absolute inset-0 bg-slate-900/35 flex items-center justify-center text-white">
                              <Check className="w-4 h-4 stroke-[3]" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 6. Détails optionnels (Coloris & Description — sans doublon) */}
          <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="new-product-colors" className="block font-semibold text-slate-800 mb-1.5">
                Coloris <span className="font-normal text-slate-400">(facultatif)</span>
              </label>
              <input
                id="new-product-colors"
                type="text"
                value={colorsInput}
                onChange={(e) => setColorsInput(e.target.value)}
                placeholder="Ex: Noir, Émeraude, Doré"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="new-product-desc" className="block font-semibold text-slate-800 mb-1.5">
                Note / Description <span className="font-normal text-slate-400">(facultatif)</span>
              </label>
              <input
                id="new-product-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex: Tissu fluide, finitions main..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Alert if no permission */}
          {!canSubmit && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                <strong>Accès restreint :</strong> votre profil ne permet pas{' '}
                {isEditMode ? 'de modifier cet article.' : "d'ajouter un article."}
              </span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={!canSubmit || isProcessingImage || isSubmitting}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                canSubmit && !isProcessingImage && !isSubmitting
                  ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              {isSubmitting ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : isEditMode ? (
                <Save className="w-4 h-4" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>
                {isSubmitting
                  ? 'Enregistrement...'
                  : isEditMode
                  ? 'Enregistrer les modifications'
                  : 'Enregistrer le vêtement'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
