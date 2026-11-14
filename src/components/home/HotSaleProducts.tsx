"use client";

import React, { useState, useEffect } from "react";
import { Flame } from "lucide-react";
import ProductCard from "../product/ProductCard";
import { ProductCardSkeleton } from "../product/ProductCardSkeleton";
import { Product } from "@/types";
import { toStorefrontProduct } from "@/lib/services/products";
import { productService } from "@/services/product.service";

export default function HotSaleProducts() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let isMounted = true;

    async function loadHotSale() {
      setLoading(true);
      try {
        const rawProducts = await productService.getHotSaleProducts();
        if (isMounted && Array.isArray(rawProducts) && rawProducts.length > 0) {
          // Take exactly 12 products
          const storefrontProducts = rawProducts.slice(0, 12).map(toStorefrontProduct);
          setProducts(storefrontProducts);
        }
      } catch (err) {
        console.error("Hot Sale section load error:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadHotSale();

    return () => {
      isMounted = false;
    };
  }, []);

  if (!loading && products.length === 0) {
    return null;
  }

  return (
    <section
      id="hot-sale-products"
      aria-label="Hot Sale Products"
      className="mx-auto max-w-[1728px] 2xl:max-w-[1760px] px-4 sm:px-6 lg:px-8 xl:px-8 w-full"
    >
      {/* Section Heading */}
      <div className="mb-2 sm:mb-2.5 text-left flex flex-col sm:flex-row sm:items-end justify-between gap-1">
        <div className="flex items-center gap-2">
          <h2 className="text-fluid-h2 font-display font-bold uppercase tracking-tight text-foreground leading-none">
            HOT SALE
          </h2>
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-black uppercase tracking-wider bg-rose-500 text-white shadow-xs">
            <Flame size={12} className="animate-pulse" /> RANDOM SELECTION
          </span>
        </div>
      </div>

      {/* 2-Row x 6-Column Desktop Grid (12 Products Total) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-3.5 xl:gap-4">
        {loading
          ? Array.from({ length: 12 }).map((_, idx) => (
              <ProductCardSkeleton key={`hot-sale-skel-${idx}`} />
            ))
          : products.map((product, idx) => (
              <ProductCard
                key={`hot-sale-${product.id}-${idx}`}
                product={product}
                priority={idx < 6}
              />
            ))}
      </div>
    </section>
  );
}
