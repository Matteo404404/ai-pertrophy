"""
Nutrition food lookup - searches USDA FoodData Central, falls back to Ollama.
Nutrients are matched by FoodData Central nutrient ID.
"""

import os
import json
import logging
import requests
from pathlib import Path
from typing import List, Dict

from dotenv import load_dotenv

logger = logging.getLogger(__name__)

# FoodData Central nutrient IDs. Each UI key is a sum of terms; each term takes the
# first ID present for that food, with a factor that converts to the unit the UI shows.
# Matching by ID avoids the name collisions of substring matching (kcal and kJ both
# called "Energy", "fat" inside every "Fatty acids" row, "ala" inside "Alanine").
NUTRIENT_IDS = {
    "calories": [[(1008, 1), (2047, 1), (2048, 1)]],  # kcal; Atwater energy when 1008 is absent
    "protein_g": [[(1003, 1)]],
    "carbs_g": [[(1005, 1), (1050, 1)]],  # by difference, else by summation
    "fats_g": [[(1004, 1)]],
    "Fiber": [[(1079, 1)]],
    "Vitamin A": [[(1104, 1), (1106, 3.33)]],  # IU; from RAE ug it is an approximation
    "Vitamin D3": [[(1110, 1), (1114, 40.0)]],  # IU
    "Vitamin E": [[(1109, 1)]],  # mg alpha-tocopherol
    "Vitamin K": [[(1185, 1)]],  # ug phylloquinone
    "Vitamin C": [[(1162, 1)]],  # mg
    # mg; biotin and B12 are reported in ug
    "B-Complex": [[(1165, 1)], [(1166, 1)], [(1167, 1)], [(1170, 1)], [(1175, 1)],
                  [(1176, 0.001)], [(1178, 0.001)]],
    "Folate": [[(1190, 1), (1177, 1)]],  # ug DFE, else total
    "Magnesium": [[(1090, 1)]],
    "Zinc": [[(1095, 1)]],
    "Iron": [[(1089, 1)]],
    "Calcium": [[(1087, 1)]],
    "Sodium": [[(1093, 1)]],
    "Water": [[(1051, 0.001)]],  # g -> L
    # g; ALA (c,c,c, else undifferentiated 18:3) + EPA + DHA + DPA
    "Omega-3": [[(1404, 1), (1270, 1)], [(1278, 1)], [(1272, 1)], [(1280, 1)]],
}


def nutrients_per_100g(food_nutrients: List[Dict]) -> Dict[str, float]:
    """Map a FoodData Central foodNutrients list to the UI keys, per 100 g."""
    by_id = {}
    for n in food_nutrients:
        nid, val = n.get("nutrientId"), n.get("value")
        if nid is not None and val is not None:
            by_id[int(nid)] = float(val)
    out = {}
    for key, terms in NUTRIENT_IDS.items():
        total = 0.0
        for alternatives in terms:
            for nid, factor in alternatives:
                if nid in by_id:
                    total += by_id[nid] * factor
                    break
        out[key] = round(total, 4)
    return out


USDA_SEARCH_URL = "https://api.nal.usda.gov/fdc/v1/foods/search"
OLLAMA_URL = "http://localhost:11434/api/generate"

def _load_api_key() -> str:
    # Only the repo's own .env; a variable already set in the environment wins.
    load_dotenv(Path(__file__).resolve().parents[2] / ".env")
    return os.environ.get("USDA_API_KEY", "")

class NutritionLookup:
    def __init__(self):
        self.api_key = _load_api_key()
        self.last_source = ""

    def search_foods(self, query: str) -> List[Dict]:
        if not self.api_key: return[]
        
        params = {
            "query": query, 
            "api_key": self.api_key, 
            "pageSize": 15,
            "dataType": ["Foundation", "SR Legacy"] 
        }
        
        try:
            resp = requests.get(USDA_SEARCH_URL, params=params, timeout=10)
            resp.raise_for_status()
            data = resp.json()
        except Exception as e:
            logger.error(f"USDA API request failed: {e}")
            return[]

        results = []
        for food in data.get("foods",[]):
            entry = {
                "name": food.get("description", "Unknown"),
                "macros_per_100g": nutrients_per_100g(food.get("foodNutrients", [])),
                "measures":[{"name": "g", "weight_g": 1.0}, {"name": "oz", "weight_g": 28.3495}]
            }

            for m in food.get("foodMeasures",[]):
                name = m.get("disseminationText", "serving")
                weight = m.get("gramWeight", 0)
                if weight > 0:
                    entry["measures"].append({"name": f"{name} ({weight}g)", "weight_g": float(weight)})

            results.append(entry)
        return results

    def search_foods_ollama(self, query: str) -> List[Dict]:
        prompt = (
            f"Return ONLY a JSON array for the food '{query}'. Each object MUST have these numeric keys representing nutrients PER 100 GRAMS: "
            "name, calories, protein_g, carbs_g, fats_g, Fiber, Vitamin A, Vitamin D3, Vitamin E, Vitamin K, "
            "Vitamin C, B-Complex, Folate, Magnesium, Zinc, Iron, Calcium, Sodium, Water, Omega-3. "
            "Also include a 'common_serving' string (e.g. '1 cup') and 'common_serving_grams' numeric weight. "
            "Provide accurate estimates. No markdown, just JSON."
        )
        try:
            resp = requests.post(OLLAMA_URL, json={"model": "qwen3:1.7b", "prompt": prompt, "stream": False}, timeout=15)
            resp.raise_for_status()
            cleaned = resp.json().get("response", "").strip()
            if cleaned.startswith("```"):
                cleaned = "\n".join([l for l in cleaned.split("\n") if not l.strip().startswith("```")])
            parsed = json.loads(cleaned)
            if not isinstance(parsed, list): parsed = [parsed]
            
            formatted_results =[]
            for item in parsed:
                entry = {
                    "name": item.get("name", "Unknown"),
                    "macros_per_100g": {},
                    "measures":[{"name": "g", "weight_g": 1.0}, {"name": "oz", "weight_g": 28.3495}]
                }
                for key in NUTRIENT_IDS.keys():
                    entry["macros_per_100g"][key] = float(item.get(key, 0.0))
                
                srv_name = item.get("common_serving")
                srv_weight = float(item.get("common_serving_grams", 0))
                if srv_name and srv_weight > 0:
                    entry["measures"].append({"name": f"{srv_name} ({srv_weight}g)", "weight_g": srv_weight})
                    
                formatted_results.append(entry)
            return formatted_results
        except Exception as e:
            logger.error(f"Ollama lookup failed: {e}")
            return[]

    def search(self, query: str) -> List[Dict]:
        query = query.strip()
        if not query: return[]
        results = self.search_foods(query)
        if results:
            self.last_source = "USDA FoodData Central (Foundation/Legacy)"
            return results
        results = self.search_foods_ollama(query)
        if results:
            self.last_source = "Ollama (AI estimate)"
            return results
        self.last_source = ""
        return[]