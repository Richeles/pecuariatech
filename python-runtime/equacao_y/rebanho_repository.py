from supabase_client import supabase


async def obter_rebanho(user_id: str):
    """
    Lê o resumo canônico da tabela atual de animais.
    A view legada vw_rebanho aponta para rebanho e não representa
    os registros persistidos pelo Importador Universal.
    """
    response = (
        supabase.table("vw_rebanho_resumo")
        .select("*")
        .eq("user_id", user_id)
        .execute()
    )

    if not response.data:
        return None

    row = response.data[0]
    return {
        "quantidade": row.get("total_animais"),
        "peso_medio": row.get("peso_medio"),
        "gmd_medio": row.get("gmd_medio"),
        "total_lotes": row.get("total_lotes"),
        "total_piquetes": row.get("total_piquetes"),
    }
