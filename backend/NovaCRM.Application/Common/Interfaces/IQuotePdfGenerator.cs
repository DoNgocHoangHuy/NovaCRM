using NovaCRM.Application.Features.Quotes;

namespace NovaCRM.Application.Common.Interfaces;

public interface IQuotePdfGenerator
{
    byte[] Generate(QuoteDetail quote);
}
